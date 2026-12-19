-- Independent professional application foundation.
-- Forward-only. Review and validate on an isolated Supabase branch before rollout.
-- Reuses professional_profiles.languages/specialties, existing verification records,
-- portfolio moderation and provider location/availability structures.

create table if not exists public.professional_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  provider_account_id uuid unique references public.provider_accounts(id) on delete set null,
  application_status text not null default 'draft'
    check (application_status in ('draft','submitted','under_review','changes_requested','approved','rejected','withdrawn')),
  delivery_modes text[] not null default '{}'::text[]
    check (cardinality(delivery_modes) <= 2 and delivery_modes <@ array['studio','mobile']::text[]),
  current_section text not null default 'professional_profile'
    check (current_section in ('professional_profile','services','locations','availability','verification','booking_policy','payout_readiness','review')),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewer_note text check (reviewer_note is null or length(reviewer_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists professional_applications_status_created_idx
  on public.professional_applications (application_status, created_at);

create table if not exists public.professional_application_sections (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.professional_applications(id) on delete cascade,
  section_key text not null
    check (section_key in ('professional_profile','services','locations','availability','verification','booking_policy','payout_readiness')),
  section_status text not null default 'not_started'
    check (section_status in ('not_started','in_progress','completed','needs_attention')),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (application_id, section_key)
);

create table if not exists public.professional_application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.professional_applications(id) on delete cascade,
  actor_user_id uuid, -- retained as an audit identifier; deliberately no user FK
  event_type text not null check (length(btrim(event_type)) between 2 and 80),
  from_status text,
  to_status text,
  event_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(event_data) = 'object' and pg_column_size(event_data) <= 16384),
  created_at timestamptz not null default now()
);

create index if not exists professional_application_events_history_idx
  on public.professional_application_events (application_id, created_at desc);

create or replace function public.prevent_professional_application_event_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  -- Permit FK-driven cascade deletes when an auth identity is rolled back/deleted.
  -- Direct updates/deletes remain blocked; the table is service-role write-only.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'professional_application_events_are_append_only';
end;
$function$;

drop trigger if exists professional_application_events_no_update on public.professional_application_events;
create trigger professional_application_events_no_update
  before update or delete on public.professional_application_events
  for each row execute function public.prevent_professional_application_event_mutation();

-- Qualifications are self-declared initially; verification is a separate reviewer action.
-- Evidence continues to use the existing private professional verification document store.
create table if not exists public.professional_qualifications (
  id uuid primary key default gen_random_uuid(),
  professional_profile_id uuid not null references public.professional_profiles(id) on delete cascade,
  qualification_type text not null
    check (qualification_type in ('certificate','course','licence','apprenticeship','experience','other')),
  title text not null check (length(btrim(title)) between 2 and 160),
  institution text check (institution is null or length(btrim(institution)) <= 160),
  issued_on date,
  expires_on date,
  verification_id uuid references public.professional_verifications(id) on delete set null,
  verification_status text not null default 'self_attested'
    check (verification_status in ('self_attested','pending_review','verified','rejected')),
  is_public boolean not null default false,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_on is null or issued_on is null or expires_on >= issued_on)
);

create index if not exists professional_qualifications_profile_idx
  on public.professional_qualifications (professional_profile_id, created_at);

-- Customer-facing booking rules. Monetary collection and payment-provider details are
-- deliberately excluded from this onboarding foundation.
create table if not exists public.professional_booking_policies (
  id uuid primary key default gen_random_uuid(),
  professional_profile_id uuid not null unique references public.professional_profiles(id) on delete cascade,
  advance_booking_days smallint not null default 60 check (advance_booking_days between 0 and 365),
  minimum_notice_hours smallint not null default 2 check (minimum_notice_hours between 0 and 720),
  cancellation_notice_hours smallint not null default 24 check (cancellation_notice_hours between 0 and 720),
  reschedule_notice_hours smallint not null default 24 check (reschedule_notice_hours between 0 and 720),
  deposit_required boolean not null default false,
  deposit_percentage smallint not null default 0 check (deposit_percentage between 0 and 100),
  customer_policy_note text check (customer_policy_note is null or length(customer_policy_note) <= 1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (deposit_required and deposit_percentage between 1 and 100)
    or (not deposit_required and deposit_percentage = 0)
  )
);

-- Readiness state only. No bank, wallet, M-Pesa, account or identity details are stored here.
create table if not exists public.professional_payout_readiness (
  id uuid primary key default gen_random_uuid(),
  professional_profile_id uuid not null unique references public.professional_profiles(id) on delete cascade,
  readiness_status text not null default 'not_started'
    check (readiness_status in ('not_started','pending','ready','blocked')),
  currency_code character(3) not null default 'KES'
    check (currency_code ~ '^[A-Z]{3}$'),
  internal_note text check (internal_note is null or length(internal_note) <= 1000),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  ready_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.professional_applications enable row level security;
alter table public.professional_application_sections enable row level security;
alter table public.professional_application_events enable row level security;
alter table public.professional_qualifications enable row level security;
alter table public.professional_booking_policies enable row level security;
alter table public.professional_payout_readiness enable row level security;

revoke all on table public.professional_applications,
  public.professional_application_sections,
  public.professional_application_events,
  public.professional_qualifications,
  public.professional_booking_policies,
  public.professional_payout_readiness
from public, anon, authenticated;

grant all on table public.professional_applications,
  public.professional_application_sections,
  public.professional_application_events,
  public.professional_qualifications,
  public.professional_booking_policies,
  public.professional_payout_readiness
to service_role;

revoke all on sequence public.professional_application_events_id_seq from public, anon, authenticated;
grant usage, select on sequence public.professional_application_events_id_seq to service_role;

create or replace function public.create_professional_application(
  p_user_id uuid,
  p_delivery_modes text[] default '{}'::text[]
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_application_id uuid;
  v_modes text[] := coalesce(p_delivery_modes, '{}'::text[]);
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'valid_professional_user_required';
  end if;
  if cardinality(v_modes) > 2 or not (v_modes <@ array['studio','mobile']::text[]) then
    raise exception 'invalid_professional_delivery_modes';
  end if;

  insert into public.professional_applications (user_id, delivery_modes)
  values (p_user_id, v_modes)
  returning id into v_application_id;

  insert into public.professional_application_sections (application_id, section_key)
  values
    (v_application_id, 'professional_profile'),
    (v_application_id, 'services'),
    (v_application_id, 'locations'),
    (v_application_id, 'availability'),
    (v_application_id, 'verification'),
    (v_application_id, 'booking_policy'),
    (v_application_id, 'payout_readiness');

  insert into public.professional_application_events (
    application_id, actor_user_id, event_type, to_status, event_data
  ) values (
    v_application_id, p_user_id, 'application_created', 'draft',
    jsonb_build_object('delivery_modes', v_modes)
  );

  return v_application_id;
end;
$function$;

revoke all on function public.create_professional_application(uuid, text[]) from public, anon, authenticated;
grant execute on function public.create_professional_application(uuid, text[]) to service_role;

comment on table public.professional_applications is
  'One resumable independent professional application per auth user; moderation state is server controlled.';
comment on table public.professional_application_sections is
  'Server-maintained progress markers; source data remains in the existing provider/profile/service tables.';
comment on table public.professional_application_events is
  'Append-only audit history for professional application lifecycle transitions.';
comment on table public.professional_qualifications is
  'Professional self-declared qualifications with separate review status; documents use the existing private verification store.';
comment on table public.professional_booking_policies is
  'Professional customer-facing booking policy configuration; no payment-provider credentials are stored.';
comment on table public.professional_payout_readiness is
  'Payout readiness status only; intentionally stores no bank, wallet, M-Pesa or account details.';
