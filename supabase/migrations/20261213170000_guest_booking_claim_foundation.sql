-- Guest booking foundation: allow an appointment to exist before a customer account
-- is created, and persist only a one-way hash of its single-use claim token.
-- This migration is intentionally additive and is not applied to any database here.

begin;

alter table public.appointments
  alter column customer_id drop not null,
  add column guest_name text,
  add column guest_email text,
  add column guest_phone text,
  add column guest_idempotency_key text;

alter table public.appointments
  add constraint appointments_guest_identity_check
  check (
    (
      customer_id is not null
      and guest_name is null
      and guest_email is null
      and guest_phone is null
      and guest_idempotency_key is null
    )
    or
    (
      customer_id is null
      and length(btrim(coalesce(guest_name, ''))) between 2 and 80
      and length(btrim(coalesce(guest_email, ''))) between 5 and 254
      and position('@' in btrim(guest_email)) > 1
      and (
        guest_phone is null
        or length(btrim(guest_phone)) between 7 and 32
      )
      and guest_idempotency_key is not null
      and length(btrim(guest_idempotency_key)) between 16 and 128
    )
  );

create unique index appointments_guest_idempotency_key_uidx
  on public.appointments (salon_id, guest_idempotency_key)
  where customer_id is null and guest_idempotency_key is not null;

create index appointments_guest_email_lookup_idx
  on public.appointments (salon_id, lower(guest_email))
  where customer_id is null and guest_email is not null;

create unique index appointments_id_salon_uidx
  on public.appointments (id, salon_id);

create table public.guest_booking_claims (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  appointment_id uuid not null unique,
  token_hash bytea not null,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  claimed_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),

  constraint guest_booking_claims_appointment_salon_fk
    foreign key (appointment_id, salon_id)
    references public.appointments(id, salon_id) on delete cascade,
  constraint guest_booking_claims_token_hash_length_check
    check (octet_length(token_hash) = 32),
  constraint guest_booking_claims_expiry_check
    check (expires_at > created_at),
  constraint guest_booking_claims_claim_pair_check
    check (
      (claimed_at is null and claimed_by is null)
      or (claimed_at is not null and claimed_by is not null)
    )
);

create unique index guest_booking_claims_token_hash_uidx
  on public.guest_booking_claims (token_hash);

create index guest_booking_claims_expiry_idx
  on public.guest_booking_claims (expires_at)
  where claimed_at is null;

alter table public.guest_booking_claims enable row level security;

-- Claim tokens and their hashes are never readable or writable through the
-- client Data API. Server-side code uses the service role and a transactional
-- claim routine added with the corresponding API implementation.
revoke all on table public.guest_booking_claims from public, anon, authenticated;
grant all on table public.guest_booking_claims to service_role;

commit;
