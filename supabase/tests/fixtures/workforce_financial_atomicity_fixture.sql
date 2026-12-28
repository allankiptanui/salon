\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
do $ begin\n  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;\n  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;\n  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;\nend $;
create table public.salons(id uuid primary key);
create table public.profiles(id uuid primary key);
create table public.salon_branches(id uuid primary key, salon_id uuid not null references public.salons(id), unique(salon_id,id));
create table public.salon_memberships(salon_id uuid references public.salons(id),user_id uuid references public.profiles(id),role text,active boolean default true,primary key(salon_id,user_id));
create table public.staff_profiles(user_id uuid primary key references public.profiles(id));
create table public.appointments(id uuid primary key);
create table public.salon_services(id uuid primary key);
create table public.staff_commission_ledger(
 id uuid primary key default gen_random_uuid(),salon_id uuid not null references public.salons(id),
 branch_id uuid not null,staff_id uuid not null references public.staff_profiles(user_id),
 appointment_id uuid references public.appointments(id),service_id uuid references public.salon_services(id),
 commission_amount integer not null,status text not null default 'accrued',
 paid_at timestamptz,paid_by uuid references public.profiles(id),payout_id uuid,
 foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id)
);
create table public.staff_commission_adjustments(
 id uuid primary key default gen_random_uuid(),salon_id uuid not null references public.salons(id),
 branch_id uuid not null,commission_ledger_id uuid not null references public.staff_commission_ledger(id),
 staff_id uuid not null references public.staff_profiles(user_id),adjustment_amount integer not null,
 status text not null default 'pending',paid_by uuid references public.profiles(id),
 paid_at timestamptz,payout_id uuid,foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id)
);
create table public.cash_drawer_sessions(id uuid primary key default gen_random_uuid(),salon_id uuid not null,branch_id uuid not null,closed_at timestamptz,opened_at timestamptz default now());
create table public.cash_drawer_entries(id uuid primary key default gen_random_uuid(),salon_id uuid,branch_id uuid,session_id uuid references public.cash_drawer_sessions(id),entry_type text,direction text,amount integer,idempotency_key text,reference text,category text,note text,created_by uuid,unique(session_id,idempotency_key));
create table public.audit_logs(id uuid primary key default gen_random_uuid(),actor_id uuid,salon_id uuid,action text,entity text,entity_id text,meta jsonb);
create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,salon_id uuid,title text,body text);
\ir ../../migrations/20261207050746_commission_payout_reconciliation_ledger.sql
\ir ../../migrations/20261207051217_commission_payout_idempotency.sql
