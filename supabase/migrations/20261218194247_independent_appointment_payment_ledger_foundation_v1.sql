-- Provider-agnostic independent appointment payment ledger.
-- No payment provider is activated by this migration. Live charging remains disabled.

create table public.independent_appointment_payment_intents (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  payment_provider text not null check (length(btrim(payment_provider)) between 2 and 40),
  payment_method text not null check (length(btrim(payment_method)) between 2 and 40),
  payment_purpose text not null check (payment_purpose in ('deposit','balance','full','adjustment')),
  amount_minor bigint not null check (amount_minor > 0),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  status text not null default 'created' check (status in ('created','requires_action','processing','succeeded','failed','cancelled','expired')),
  idempotency_key text not null check (length(idempotency_key) between 8 and 128),
  provider_checkout_reference text,
  expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(customer_id,idempotency_key)
);
create unique index independent_payment_intents_provider_checkout_uq on public.independent_appointment_payment_intents(payment_provider,provider_checkout_reference) where provider_checkout_reference is not null;
create index independent_payment_intents_appointment_idx on public.independent_appointment_payment_intents(appointment_id,created_at desc);
create index independent_payment_intents_provider_idx on public.independent_appointment_payment_intents(provider_account_id,status,created_at desc);

create table public.independent_appointment_payments (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid not null unique references public.independent_appointment_payment_intents(id) on delete restrict,
  appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  payment_provider text not null check (length(btrim(payment_provider)) between 2 and 40),
  provider_transaction_id text,
  amount_minor bigint not null check (amount_minor > 0),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  status text not null default 'pending' check (status in ('pending','succeeded','failed','reversed')),
  authorized_at timestamptz,
  captured_at timestamptz,
  provider_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(provider_metadata)='object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index independent_appointment_payments_provider_tx_uq on public.independent_appointment_payments(payment_provider,provider_transaction_id) where provider_transaction_id is not null;
create index independent_appointment_payments_appointment_idx on public.independent_appointment_payments(appointment_id,created_at desc);
create index independent_appointment_payments_provider_idx on public.independent_appointment_payments(provider_account_id,status,created_at desc);

create table public.independent_appointment_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.independent_appointment_payments(id) on delete restrict,
  appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  status text not null default 'requested' check (status in ('requested','processing','succeeded','failed','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  provider_refund_reference text,
  requested_by uuid references public.profiles(id) on delete set null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index independent_appointment_refunds_provider_ref_uq on public.independent_appointment_refunds(provider_refund_reference) where provider_refund_reference is not null;
create index independent_appointment_refunds_payment_idx on public.independent_appointment_refunds(payment_id,status);

create table public.independent_provider_settlements (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.independent_appointment_payments(id) on delete restrict,
  appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  gross_minor bigint not null check (gross_minor > 0),
  commission_minor bigint not null default 0 check (commission_minor >= 0),
  provider_net_minor bigint not null check (provider_net_minor >= 0),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  status text not null default 'pending' check (status in ('pending','eligible','held','paid','reversed')),
  settlement_reference text,
  created_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (commission_minor <= gross_minor),
  check (provider_net_minor = gross_minor - commission_minor)
);
create unique index independent_provider_settlements_reference_uq on public.independent_provider_settlements(settlement_reference) where settlement_reference is not null;
create index independent_provider_settlements_provider_idx on public.independent_provider_settlements(provider_account_id,status,created_at desc);

create table public.independent_payment_webhook_inbox (
  id uuid primary key default gen_random_uuid(),
  payment_provider text not null check (length(btrim(payment_provider)) between 2 and 40),
  provider_event_id text not null check (length(btrim(provider_event_id)) between 1 and 200),
  event_type text not null check (length(btrim(event_type)) between 1 and 120),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  redacted_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(redacted_payload)='object' and pg_column_size(redacted_payload)<=65536),
  signature_verified boolean not null default false check (signature_verified),
  processing_status text not null default 'received' check (processing_status in ('received','processing','processed','ignored','failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error_code text,
  unique(payment_provider,provider_event_id)
);
create index independent_payment_webhook_inbox_status_idx on public.independent_payment_webhook_inbox(processing_status,received_at);

create table public.independent_appointment_payment_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('payment_intent','payment','refund','settlement')),
  entity_id uuid not null,
  appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  from_status text,
  to_status text,
  event_data jsonb not null default '{}'::jsonb check (jsonb_typeof(event_data)='object'),
  created_at timestamptz not null default now()
);
create index independent_appointment_payment_events_appointment_idx on public.independent_appointment_payment_events(appointment_id,created_at,id);

create or replace function private.guard_independent_payment_intent()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth, private as $$
declare v_appointment public.independent_appointments%rowtype;
begin
  if tg_op='INSERT' then
    select * into v_appointment from public.independent_appointments where id=new.appointment_id;
    if not found or v_appointment.provider_account_id<>new.provider_account_id or v_appointment.customer_id<>new.customer_id
      or v_appointment.currency_code::text<>new.currency_code::text or v_appointment.status not in ('pending','confirmed') then
      raise exception 'payment_intent_appointment_scope_invalid';
    end if;
    if auth.uid() is not null and new.created_by is distinct from auth.uid() then raise exception 'payment_intent_actor_mismatch'; end if;
  else
    if new.appointment_id is distinct from old.appointment_id or new.provider_account_id is distinct from old.provider_account_id
      or new.customer_id is distinct from old.customer_id or new.payment_provider is distinct from old.payment_provider
      or new.payment_method is distinct from old.payment_method or new.payment_purpose is distinct from old.payment_purpose
      or new.amount_minor is distinct from old.amount_minor or new.currency_code is distinct from old.currency_code
      or new.idempotency_key is distinct from old.idempotency_key or new.created_by is distinct from old.created_by then
      raise exception 'payment_intent_financial_snapshot_immutable';
    end if;
    if new.status is distinct from old.status and not (
      (old.status='created' and new.status in ('requires_action','processing','succeeded','failed','cancelled','expired'))
      or (old.status='requires_action' and new.status in ('processing','succeeded','failed','cancelled','expired'))
      or (old.status='processing' and new.status in ('succeeded','failed','cancelled'))
      or (old.status in ('expired','cancelled') and new.status='succeeded')
    ) then raise exception 'invalid_payment_intent_status_transition'; end if;
    new.updated_at:=now();
  end if;
  return new;
end; $$;

create or replace function private.guard_independent_payment_transaction()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth, private as $$
declare v_intent public.independent_appointment_payment_intents%rowtype;
begin
  if tg_op='INSERT' then
    select * into v_intent from public.independent_appointment_payment_intents where id=new.payment_intent_id;
    if not found or v_intent.appointment_id<>new.appointment_id or v_intent.provider_account_id<>new.provider_account_id
      or v_intent.customer_id<>new.customer_id or v_intent.payment_provider<>new.payment_provider
      or v_intent.amount_minor<>new.amount_minor or v_intent.currency_code::text<>new.currency_code::text then
      raise exception 'payment_transaction_intent_scope_mismatch';
    end if;
  else
    if new.payment_intent_id is distinct from old.payment_intent_id or new.appointment_id is distinct from old.appointment_id
      or new.provider_account_id is distinct from old.provider_account_id or new.customer_id is distinct from old.customer_id
      or new.payment_provider is distinct from old.payment_provider or new.amount_minor is distinct from old.amount_minor
      or new.currency_code is distinct from old.currency_code then raise exception 'payment_transaction_snapshot_immutable'; end if;
    if new.status is distinct from old.status and not (
      (old.status='pending' and new.status in ('succeeded','failed')) or (old.status='succeeded' and new.status='reversed')
    ) then raise exception 'invalid_payment_transaction_status_transition'; end if;
    if new.status='succeeded' and old.status<>'succeeded' then new.captured_at:=coalesce(new.captured_at,now()); end if;
    new.updated_at:=now();
  end if;
  return new;
end; $$;

create or replace function private.guard_independent_payment_refund()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth, private as $$
declare v_payment public.independent_appointment_payments%rowtype; v_reserved bigint;
begin
  if tg_op='INSERT' then
    select * into v_payment from public.independent_appointment_payments where id=new.payment_id;
    if not found or v_payment.status not in ('succeeded','reversed') or v_payment.appointment_id<>new.appointment_id
      or v_payment.provider_account_id<>new.provider_account_id or v_payment.customer_id<>new.customer_id
      or v_payment.currency_code::text<>new.currency_code::text then raise exception 'refund_payment_scope_invalid'; end if;
    select coalesce(sum(amount_minor),0) into v_reserved from public.independent_appointment_refunds
      where payment_id=new.payment_id and status in ('requested','processing','succeeded');
    if new.amount_minor>v_payment.amount_minor-v_reserved then raise exception 'refund_exceeds_remaining_captured_amount'; end if;
    if auth.uid() is not null and new.requested_by is distinct from auth.uid() then raise exception 'refund_actor_mismatch'; end if;
  else
    if new.payment_id is distinct from old.payment_id or new.appointment_id is distinct from old.appointment_id
      or new.provider_account_id is distinct from old.provider_account_id or new.customer_id is distinct from old.customer_id
      or new.amount_minor is distinct from old.amount_minor or new.currency_code is distinct from old.currency_code
      or new.requested_by is distinct from old.requested_by then raise exception 'refund_snapshot_immutable'; end if;
    if new.status is distinct from old.status and not (
      (old.status='requested' and new.status in ('processing','cancelled')) or (old.status='processing' and new.status in ('succeeded','failed'))
    ) then raise exception 'invalid_refund_status_transition'; end if;
    if new.status in ('succeeded','failed','cancelled') and old.status is distinct from new.status then new.processed_at:=coalesce(new.processed_at,now()); end if;
    new.updated_at:=now();
  end if;
  return new;
end; $$;

create or replace function private.guard_independent_provider_settlement()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth, private as $$
declare v_payment public.independent_appointment_payments%rowtype;
begin
  if tg_op='INSERT' then
    select * into v_payment from public.independent_appointment_payments where id=new.payment_id;
    if not found or v_payment.status<>'succeeded' or v_payment.appointment_id<>new.appointment_id
      or v_payment.provider_account_id<>new.provider_account_id or v_payment.amount_minor<>new.gross_minor
      or v_payment.currency_code::text<>new.currency_code::text then raise exception 'settlement_payment_scope_invalid'; end if;
  else
    if new.payment_id is distinct from old.payment_id or new.appointment_id is distinct from old.appointment_id
      or new.provider_account_id is distinct from old.provider_account_id or new.gross_minor is distinct from old.gross_minor
      or new.commission_minor is distinct from old.commission_minor or new.provider_net_minor is distinct from old.provider_net_minor
      or new.currency_code is distinct from old.currency_code then raise exception 'settlement_financial_snapshot_immutable'; end if;
    if new.status is distinct from old.status and not (
      (old.status='pending' and new.status in ('eligible','held')) or (old.status='eligible' and new.status in ('paid','held'))
      or (old.status='held' and new.status in ('eligible','paid')) or (old.status='paid' and new.status='reversed')
    ) then raise exception 'invalid_settlement_status_transition'; end if;
    if new.status='paid' and old.status<>'paid' then new.paid_at:=coalesce(new.paid_at,now()); end if;
    new.updated_at:=now();
  end if;
  if new.commission_minor>new.gross_minor or new.provider_net_minor<>new.gross_minor-new.commission_minor then
    raise exception 'settlement_net_amount_mismatch';
  end if;
  return new;
end; $$;

create or replace function private.guard_independent_payment_webhook_inbox()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private as $$
begin
  if tg_op='INSERT' then
    if not new.signature_verified then raise exception 'unverified_payment_webhook_cannot_be_persisted'; end if;
  else
    if new.payment_provider is distinct from old.payment_provider or new.provider_event_id is distinct from old.provider_event_id
      or new.event_type is distinct from old.event_type or new.payload_sha256 is distinct from old.payload_sha256
      or new.redacted_payload is distinct from old.redacted_payload or new.signature_verified is distinct from old.signature_verified then
      raise exception 'payment_webhook_payload_immutable';
    end if;
    if new.processing_status is distinct from old.processing_status and not (
      (old.processing_status='received' and new.processing_status in ('processing','ignored','failed'))
      or (old.processing_status='processing' and new.processing_status in ('processed','failed'))
    ) then raise exception 'invalid_payment_webhook_status_transition'; end if;
    if new.processing_status in ('processed','ignored','failed') and old.processing_status is distinct from new.processing_status then
      new.processed_at:=coalesce(new.processed_at,now());
    end if;
  end if;
  return new;
end; $$;

create or replace function private.log_independent_payment_ledger_event()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth, private as $$
declare
  v_entity_type text; v_entity_id uuid; v_appointment_id uuid; v_provider_account_id uuid;
  v_actor uuid; v_old_status text; v_new_status text; v_data jsonb;
begin
  v_entity_type:=case tg_table_name
    when 'independent_appointment_payment_intents' then 'payment_intent'
    when 'independent_appointment_payments' then 'payment'
    when 'independent_appointment_refunds' then 'refund'
    else 'settlement' end;
  v_entity_id:=(to_jsonb(new)->>'id')::uuid;
  v_appointment_id:=(to_jsonb(new)->>'appointment_id')::uuid;
  v_provider_account_id:=(to_jsonb(new)->>'provider_account_id')::uuid;
  v_actor:=coalesce((select auth.uid()),nullif(to_jsonb(new)->>'created_by','')::uuid,nullif(to_jsonb(new)->>'requested_by','')::uuid);
  v_old_status:=case when tg_op='UPDATE' then to_jsonb(old)->>'status' else null end;
  v_new_status:=to_jsonb(new)->>'status';
  v_data:=jsonb_strip_nulls(jsonb_build_object(
    'amount_minor',coalesce(to_jsonb(new)->>'amount_minor',to_jsonb(new)->>'gross_minor'),
    'currency_code',to_jsonb(new)->>'currency_code','payment_provider',to_jsonb(new)->>'payment_provider',
    'commission_minor',to_jsonb(new)->>'commission_minor','provider_net_minor',to_jsonb(new)->>'provider_net_minor'
  ));
  insert into public.independent_appointment_payment_events(
    entity_type,entity_id,appointment_id,provider_account_id,actor_user_id,event_type,from_status,to_status,event_data
  ) values(v_entity_type,v_entity_id,v_appointment_id,v_provider_account_id,v_actor,
    v_entity_type||'.'||case when tg_op='INSERT' then 'created' else 'status_changed' end,
    v_old_status,v_new_status,v_data);
  return new;
end; $$;

create or replace function private.prevent_independent_payment_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'Independent appointment payment events are append-only'; end; $$;

create trigger independent_payment_intent_guard before insert or update on public.independent_appointment_payment_intents for each row execute function private.guard_independent_payment_intent();
create trigger independent_payment_intent_audit after insert or update on public.independent_appointment_payment_intents for each row execute function private.log_independent_payment_ledger_event();
create trigger independent_payment_transaction_guard before insert or update on public.independent_appointment_payments for each row execute function private.guard_independent_payment_transaction();
create trigger independent_payment_transaction_audit after insert or update on public.independent_appointment_payments for each row execute function private.log_independent_payment_ledger_event();
create trigger independent_payment_refund_guard before insert or update on public.independent_appointment_refunds for each row execute function private.guard_independent_payment_refund();
create trigger independent_payment_refund_audit after insert or update on public.independent_appointment_refunds for each row execute function private.log_independent_payment_ledger_event();
create trigger independent_provider_settlement_guard before insert or update on public.independent_provider_settlements for each row execute function private.guard_independent_provider_settlement();
create trigger independent_provider_settlement_audit after insert or update on public.independent_provider_settlements for each row execute function private.log_independent_payment_ledger_event();
create trigger independent_payment_webhook_guard before insert or update on public.independent_payment_webhook_inbox for each row execute function private.guard_independent_payment_webhook_inbox();
create trigger independent_payment_events_immutable before update or delete on public.independent_appointment_payment_events for each row execute function private.prevent_independent_payment_event_mutation();

alter table public.independent_appointment_payment_intents enable row level security;
alter table public.independent_appointment_payments enable row level security;
alter table public.independent_appointment_refunds enable row level security;
alter table public.independent_provider_settlements enable row level security;
alter table public.independent_payment_webhook_inbox enable row level security;
alter table public.independent_appointment_payment_events enable row level security;

revoke all on public.independent_appointment_payment_intents from anon,authenticated;
revoke all on public.independent_appointment_payments from anon,authenticated;
revoke all on public.independent_appointment_refunds from anon,authenticated;
revoke all on public.independent_provider_settlements from anon,authenticated;
revoke all on public.independent_payment_webhook_inbox from anon,authenticated;
revoke all on public.independent_appointment_payment_events from anon,authenticated;
grant all on public.independent_appointment_payment_intents to service_role;
grant all on public.independent_appointment_payments to service_role;
grant all on public.independent_appointment_refunds to service_role;
grant all on public.independent_provider_settlements to service_role;
grant all on public.independent_payment_webhook_inbox to service_role;
grant all on public.independent_appointment_payment_events to service_role;

revoke all on function private.guard_independent_payment_intent() from public,anon,authenticated;
revoke all on function private.guard_independent_payment_transaction() from public,anon,authenticated;
revoke all on function private.guard_independent_payment_refund() from public,anon,authenticated;
revoke all on function private.guard_independent_provider_settlement() from public,anon,authenticated;
revoke all on function private.guard_independent_payment_webhook_inbox() from public,anon,authenticated;
revoke all on function private.log_independent_payment_ledger_event() from public,anon,authenticated;
revoke all on function private.prevent_independent_payment_event_mutation() from public,anon,authenticated;

comment on table public.independent_appointment_payment_intents is 'Provider-agnostic checkout intents for independent professional bookings; no direct client access.';
comment on table public.independent_appointment_payments is 'Captured payment transactions for independent appointments; no direct client access.';
comment on table public.independent_appointment_refunds is 'Auditable refund requests and provider outcomes for independent appointment payments.';
comment on table public.independent_provider_settlements is 'Provider settlement snapshots with optional commission; commission defaults to zero until business policy is configured.';
comment on table public.independent_payment_webhook_inbox is 'Idempotent inbox for signature-verified, redacted payment webhook events; raw payment payloads must not be stored.';
comment on table public.independent_appointment_payment_events is 'Append-only audit history for independent appointment payment, refund and settlement transitions.';
