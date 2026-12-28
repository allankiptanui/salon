\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
do $$
begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$$;
create table public.salons(id uuid primary key);
create table public.profiles(id uuid primary key);
alter table public.profiles add column role text not null default 'customer', add column suspended_at timestamptz, add column deleted_at timestamptz, add column email text, add column phone text;
create table public.salon_branches(id uuid primary key, salon_id uuid not null references public.salons(id), unique(salon_id,id));
create table public.salon_memberships(salon_id uuid references public.salons(id),user_id uuid references public.profiles(id),role text,active boolean default true,primary key(salon_id,user_id));
create table public.staff_profiles(user_id uuid primary key references public.profiles(id));
create table public.appointments(
 id uuid primary key,salon_id uuid,branch_id uuid,customer_id uuid,staff_id uuid,status text not null default 'pending'
);
create table public.salon_customers(salon_id uuid,customer_id uuid,active boolean not null default true,primary key(salon_id,customer_id));
create table public.salon_branch_assignments(salon_id uuid,branch_id uuid,user_id uuid,active boolean not null default true);
create table public.appointment_tips(
 id uuid primary key default gen_random_uuid(),salon_id uuid not null,branch_id uuid not null,
 appointment_id uuid not null,customer_id uuid not null,staff_id uuid not null,
 amount integer not null,currency character(3) not null default 'KES',method text not null,
 status text not null default 'pending',provider_reference text,recorded_by uuid,reconciled_by uuid,
 reconciled_at timestamptz,paid_out_at timestamptz,created_at timestamptz not null default now()
);
create unique index appointment_tips_one_active_customer_tip
 on public.appointment_tips(salon_id,appointment_id,customer_id,staff_id) where status<>'reversed';
create table public.salon_services(id uuid primary key);
create table public.staff_commission_ledger(
 id uuid primary key default gen_random_uuid(),salon_id uuid not null references public.salons(id),
 branch_id uuid not null,staff_id uuid not null references public.staff_profiles(user_id),
 appointment_id uuid references public.appointments(id),service_id uuid references public.salon_services(id),
 commission_amount integer not null,currency text not null default 'KES',status text not null default 'accrued',
 approved_by uuid references public.profiles(id),paid_at timestamptz,paid_by uuid references public.profiles(id),payout_id uuid,
 foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id)
);
create table public.staff_commission_adjustments(
 id uuid primary key default gen_random_uuid(),salon_id uuid not null references public.salons(id),
 branch_id uuid not null,commission_ledger_id uuid not null references public.staff_commission_ledger(id),
 staff_id uuid not null references public.staff_profiles(user_id),adjustment_amount integer not null,
 adjustment_type text not null default 'adjustment',reason text not null default 'fixture reason',
 status text not null default 'pending',created_by uuid references public.profiles(id),approved_by uuid references public.profiles(id),
 created_at timestamptz default now(),approved_at timestamptz,idempotency_key text,
 paid_by uuid references public.profiles(id),paid_at timestamptz,payout_id uuid,foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id)
);
\ir ../../migrations/20261207045139_commission_adjustment_no_self_approval.sql
create table public.cash_drawer_sessions(id uuid primary key default gen_random_uuid(),salon_id uuid not null,branch_id uuid not null,closed_at timestamptz,opened_at timestamptz default now());
create table public.cash_drawer_entries(id uuid primary key default gen_random_uuid(),salon_id uuid,branch_id uuid,session_id uuid references public.cash_drawer_sessions(id),entry_type text,direction text,amount integer,idempotency_key text,reference text,category text,note text,created_by uuid,unique(session_id,idempotency_key));
create table public.audit_logs(id uuid primary key default gen_random_uuid(),actor_id uuid,salon_id uuid,action text,entity text,entity_id text,meta jsonb);
create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,salon_id uuid,title text,body text,event_class text not null default 'transactional',created_at timestamptz not null default now());
create table public.notification_delivery_jobs(
 id uuid primary key default gen_random_uuid(),salon_id uuid not null,user_id uuid not null,
 notification_id uuid,channel text not null,status text not null default 'queued',
 attempts integer not null default 0,next_attempt_at timestamptz not null default now(),
 event_class text not null default 'transactional',idempotency_key text,max_attempts integer not null default 5,
 locked_at timestamptz,provider_reference text,last_error text,delivered_at timestamptz,sent_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index notification_delivery_fixture_uq on public.notification_delivery_jobs(notification_id,channel) where notification_id is not null;
create schema auth;
create or replace function auth.role() returns text language sql stable as $$
 select current_setting('request.jwt.claim.role',true)
$$;
\ir ../../migrations/20261207050746_commission_payout_reconciliation_ledger.sql
\ir ../../migrations/20261207050946_cash_commission_payout_drawer_entries.sql
\ir ../../migrations/20261207051217_commission_payout_idempotency.sql
\ir ../../migrations/20261207051738_commission_payout_target_idempotency.sql
\ir ../../migrations/20261220113212_commission_idempotency_conflict_hardening_v1.sql
\ir ../../migrations/20261220113222_commission_idempotency_coalesce_expression_fix_v1.sql
\ir ../../migrations/20261229110000_workforce_tip_atomic_writers_v1.sql

\ir ../../migrations/20261229120000_workforce_commission_approval_atomic_v1.sql
\ir ../../migrations/20261229130000_workforce_commission_adjustment_decisions_atomic_v1.sql

\ir ../../migrations/20261229140000_salon_notification_outbox_reliability_v1.sql
