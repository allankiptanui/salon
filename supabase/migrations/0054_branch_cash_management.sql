-- 0054: branch cash operations, cashier authority, receipts and reconciliation.
-- Commit for local testing only. Do not apply to the connected hosted database yet.
begin;

-- Receptionists are salon-scoped cash operators, not stylists or managers.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['customer','staff','receptionist','manager','admin']::text[]));
alter table public.salon_memberships drop constraint if exists salon_memberships_role_check;
alter table public.salon_memberships add constraint salon_memberships_role_check
  check (role = any (array['owner','admin','manager','receptionist','staff']::text[]));

-- Enforce no overlapping active appointments at the database level. A read-only
-- preflight against the current project found no existing overlapping active pairs.
alter table public.appointments
  add constraint appointments_no_overlapping_active
  exclude using gist (
    staff_id with =,
    tstzrange(starts_at,ends_at,'[)') with &&
  )
  where (status in ('pending','confirmed','arrived','waiting','in_service'));

alter table public.salon_payments
  add column if not exists payment_kind text,
  add column if not exists amount_received integer,
  add column if not exists change_due integer not null default 0,
  add column if not exists receipt_number text,
  add column if not exists collected_by uuid references public.profiles(id),
  add column if not exists cash_drawer_session_id uuid;
alter table public.salon_payments add constraint salon_payments_payment_kind_check
  check (payment_kind is null or payment_kind in ('deposit','balance','full'));
alter table public.salon_payments add constraint salon_payments_cash_amounts_check
  check ((amount_received is null or amount_received >= amount) and change_due >= 0
    and (amount_received is null or amount_received - amount = change_due));
create unique index if not exists salon_payments_receipt_number_uq
  on public.salon_payments(receipt_number) where receipt_number is not null;

create table if not exists public.cash_drawer_sessions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  opened_by uuid not null references public.profiles(id),
  opened_at timestamptz not null default now(),
  opening_float integer not null check (opening_float >= 0),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  expected_closing integer,
  counted_closing integer,
  variance integer,
  closing_note text,
  created_at timestamptz not null default now(),
  constraint cash_drawer_session_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint cash_drawer_session_close_check check (
    (closed_at is null and closed_by is null and expected_closing is null and counted_closing is null and variance is null)
    or (closed_at is not null and closed_by is not null and expected_closing is not null
      and counted_closing is not null and variance = counted_closing - expected_closing)
  )
);
create unique index if not exists cash_drawer_one_open_per_branch
  on public.cash_drawer_sessions(salon_id,branch_id) where closed_at is null;
create index if not exists cash_drawer_sessions_branch_date
  on public.cash_drawer_sessions(salon_id,branch_id,opened_at desc);

alter table public.salon_payments add constraint salon_payments_cash_drawer_session_fk foreign key (cash_drawer_session_id) references public.cash_drawer_sessions(id) on delete restrict;

create table if not exists public.cash_drawer_entries (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  session_id uuid not null references public.cash_drawer_sessions(id) on delete restrict,
  entry_type text not null check (entry_type in ('payment','expense','refund','cash_drop','adjustment')),
  direction text not null check (direction in ('in','out')),
  amount integer not null check (amount > 0),
  payment_id uuid references public.salon_payments(id) on delete restrict,
  idempotency_key text,
  reference text,
  category text,
  note text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint cash_drawer_entry_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id)
);
create index if not exists cash_drawer_entries_session_date
  on public.cash_drawer_entries(session_id,created_at);
create unique index if not exists cash_drawer_entry_payment_uq
  on public.cash_drawer_entries(payment_id) where payment_id is not null and entry_type='payment';
create unique index if not exists cash_drawer_entry_idempotency_uq
  on public.cash_drawer_entries(session_id,idempotency_key) where idempotency_key is not null;

create table if not exists public.cash_refund_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  payment_id uuid not null references public.salon_payments(id) on delete restrict,
  amount integer not null check (amount > 0),
  reason text not null check (length(trim(reason)) between 5 and 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles(id),
  decided_by uuid references public.profiles(id),
  decision_note text,
  refund_reference text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint cash_refund_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint cash_refund_no_self_approval check (decided_by is null or decided_by<>requested_by)
);
create index if not exists cash_refund_inbox_idx
  on public.cash_refund_requests(salon_id,status,created_at desc);

create table if not exists public.cash_day_reconciliations (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  business_date date not null,
  opening_float integer not null,
  collections integer not null,
  expenses integer not null,
  refunds integer not null,
  expected_closing integer not null,
  counted_closing integer not null,
  variance integer not null,
  prepared_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  note text,
  constraint cash_day_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint cash_day_unique unique (salon_id,branch_id,business_date),
  constraint cash_day_variance_check check (variance=counted_closing-expected_closing)
);
create index if not exists cash_day_reconciliation_date
  on public.cash_day_reconciliations(salon_id,branch_id,business_date desc);

alter table public.cash_drawer_sessions enable row level security;
alter table public.cash_drawer_entries enable row level security;
alter table public.cash_refund_requests enable row level security;
alter table public.cash_day_reconciliations enable row level security;
revoke all on public.cash_drawer_sessions,public.cash_drawer_entries,public.cash_refund_requests,public.cash_day_reconciliations from public,anon,authenticated;
grant all on public.cash_drawer_sessions,public.cash_drawer_entries,public.cash_refund_requests,public.cash_day_reconciliations to service_role;

create or replace function public.cash_actor_can_access_branch(p_actor uuid,p_salon uuid,p_branch uuid,p_roles text[])
returns boolean language sql stable security definer set search_path=public as $$
  select exists(
    select 1 from public.salon_memberships m
    join public.profiles p on p.id=m.user_id
    where m.salon_id=p_salon and m.user_id=p_actor and m.active
      and p.suspended_at is null and p.deleted_at is null
      and m.role=any(p_roles)
      and (
        m.role in ('owner','admin')
        or exists(select 1 from public.salon_branch_assignments ba
          where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=p_branch and ba.active)
      )
  );
$$;

create or replace function public.open_cash_drawer_for_salon(
  p_actor uuid,p_salon uuid,p_branch uuid,p_opening_float integer
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if p_opening_float is null or p_opening_float<0 then raise exception 'invalid_opening_float'; end if;
  if not public.cash_actor_can_access_branch(p_actor,p_salon,p_branch,array['owner','admin','manager','receptionist']) then
    raise exception 'forbidden';
  end if;
  insert into public.cash_drawer_sessions(salon_id,branch_id,opened_by,opening_float)
  values(p_salon,p_branch,p_actor,p_opening_float) returning id into v_id;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'cash.drawer.opened','cash_drawer_session',v_id::text,
    jsonb_build_object('branch_id',p_branch,'opening_float',p_opening_float));
  return v_id;
exception when unique_violation then raise exception 'drawer_already_open';
end;
$$;

create or replace function public.record_cash_payment_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_session uuid,p_amount_received integer,p_idempotency_key text,p_confirmed boolean
) returns table(payment_id uuid,amount_applied integer,amount_received integer,change_due integer,
  receipt_number text,payment_status text,appointment_status text)
language plpgsql security definer set search_path=public as $$
declare
  a public.appointments%rowtype;
  v_drawer public.cash_drawer_sessions%rowtype;
  v_percent integer;
  v_deposit_due integer;
  v_paid integer;
  v_apply integer;
  v_change integer;
  v_receipt text;
  v_existing public.salon_payments%rowtype;
begin
  if p_confirmed is distinct from true then raise exception 'physical_cash_confirmation_required'; end if;
  if p_amount_received is null or p_amount_received<1 or p_amount_received>1000000 then raise exception 'invalid_cash_amount'; end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then raise exception 'invalid_idempotency_key'; end if;
  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if not public.cash_actor_can_access_branch(p_actor,p_salon,a.branch_id,array['owner','admin','manager','receptionist']) then raise exception 'forbidden'; end if;
  if a.status not in ('pending','confirmed','arrived','waiting','in_service','completed') then raise exception 'appointment_not_payable'; end if;
  select * into v_existing from public.salon_payments
   where salon_id=p_salon and customer_id=a.customer_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.appointment_id<>a.id or v_existing.provider<>'cash' or coalesce(v_existing.amount_received,v_existing.amount)<>p_amount_received then raise exception 'idempotency_key_conflict'; end if;
    return query select v_existing.id,v_existing.amount,coalesce(v_existing.amount_received,v_existing.amount),
      v_existing.change_due,v_existing.receipt_number,a.payment_status,a.status;
    return;
  end if;
  select * into v_drawer from public.cash_drawer_sessions
   where id=p_session and salon_id=p_salon and branch_id=a.branch_id and closed_at is null for update;
  if not found then raise exception 'drawer_required'; end if;
  v_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  select coalesce(sum(amount),0)::integer into v_paid from public.salon_payments
   where salon_id=p_salon and appointment_id=a.id and status='succeeded';
  if a.payment_status='paid' or v_paid>=a.price then raise exception 'already_paid'; end if;
  v_deposit_due:=case when a.deposit_waived_at is not null then 0 else greatest(1,ceil(a.price*v_percent/100.0)::integer) end;
  if a.payment_status='unpaid' and a.status in ('pending','confirmed') and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now() then
    raise exception 'appointment_hold_expired';
  end if;
  if a.payment_status='unpaid' and a.status not in ('pending','confirmed','arrived','waiting') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status='unpaid' and v_paid>=v_deposit_due then raise exception 'deposit_already_satisfied'; end if;
  if a.payment_status='deposit_paid' and v_paid< v_deposit_due then raise exception 'deposit_required'; end if;
  v_apply:=least(p_amount_received,greatest(0,a.price-v_paid));
  if v_apply<1 then raise exception 'already_paid'; end if;
  v_change:=p_amount_received-v_apply;
  v_receipt:='LIL-CASH-'||to_char(now() at time zone 'Africa/Nairobi','YYMMDD')||'-'||lpad(nextval('public.cash_receipt_seq')::text,6,'0');
  insert into public.salon_payments(
    salon_id,branch_id,appointment_id,customer_id,provider,currency,amount,status,idempotency_key,
    completed_at,payment_kind,amount_received,change_due,receipt_number,collected_by,cash_drawer_session_id
  ) values(
    p_salon,a.branch_id,a.id,a.customer_id,'cash','KES',v_apply,'succeeded',p_idempotency_key,
    now(),case when a.payment_status='unpaid' then 'deposit' when v_paid+v_apply>=a.price then 'balance' else 'balance' end,
    p_amount_received,v_change,v_receipt,p_actor,p_session
  ) returning id into payment_id;
  insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,payment_id,reference,note,created_by)
  values(p_salon,a.branch_id,p_session,'payment','in',v_apply,payment_id,v_receipt,
    'Cash payment applied after change returned',p_actor);
  amount_applied:=v_apply; amount_received:=p_amount_received; change_due:=v_change; receipt_number:=v_receipt;
  payment_status:=case when v_paid+v_apply>=a.price then 'paid' when v_paid+v_apply>=v_deposit_due then 'deposit_paid' else 'unpaid' end;
  appointment_status:=case when payment_status='unpaid' then a.status when a.status='pending' then 'confirmed' else a.status end;
  update public.appointments set payment_status=record_cash_payment_for_salon.payment_status,
    status=record_cash_payment_for_salon.appointment_status,
    payment_hold_expires_at=case when record_cash_payment_for_salon.payment_status='unpaid' then payment_hold_expires_at else null end,
    updated_at=now() where id=a.id and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Cash payment received',
    'We received KES '||v_apply::text||' in cash. Receipt: '||v_receipt||
    case when v_change>0 then '. Change returned: KES '||v_change::text else '' end);
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.staff_id,p_salon,'Booking deposit received','Cash payment has been recorded for an appointment assigned to you.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'payment.cash.received','payment',payment_id::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'amount_applied',v_apply,
      'amount_received',p_amount_received,'change_due',v_change,'receipt_number',v_receipt,'drawer_session_id',p_session,'physical_cash_confirmed',true));
  return next;
end;
$$;

create or replace function public.add_cash_expense_for_salon(
 p_actor uuid,p_salon uuid,p_session uuid,p_amount integer,p_category text,p_note text,p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=public as $$
declare d public.cash_drawer_sessions%rowtype; v_id uuid; v_balance integer; v_existing public.cash_drawer_entries%rowtype;
begin
 if p_amount is null or p_amount<1 or p_amount>1000000 or length(trim(coalesce(p_category,'')))<2
   or length(p_category)>80 or length(trim(coalesce(p_note,'')))<3 or length(p_note)>500
   or length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then raise exception 'invalid_expense'; end if;
 select * into d from public.cash_drawer_sessions where id=p_session and salon_id=p_salon and closed_at is null for update;
 if not found then raise exception 'drawer_required'; end if;
 if not public.cash_actor_can_access_branch(p_actor,p_salon,d.branch_id,array['owner','admin','manager','receptionist']) then raise exception 'forbidden'; end if;
 select * into v_existing from public.cash_drawer_entries where session_id=d.id and idempotency_key=p_idempotency_key;
 if found then
   if v_existing.amount<>p_amount or v_existing.category<>trim(p_category) or v_existing.note<>trim(p_note) or v_existing.entry_type<>'expense' then raise exception 'idempotency_key_conflict'; end if;
   return v_existing.id;
 end if;
 select d.opening_float+coalesce(sum(amount) filter(where direction='in'),0)-coalesce(sum(amount) filter(where direction='out'),0)
   into v_balance from public.cash_drawer_entries where session_id=d.id;
 if p_amount>v_balance then raise exception 'insufficient_drawer_cash'; end if;
 insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,category,note,created_by,idempotency_key)
 values(p_salon,d.branch_id,d.id,'expense','out',p_amount,trim(p_category),trim(p_note),p_actor,p_idempotency_key) returning id into v_id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.expense.recorded','cash_drawer_entry',v_id::text,
  jsonb_build_object('branch_id',d.branch_id,'amount',p_amount,'category',p_category));
 return v_id;
end;
$$;

create or replace function public.close_cash_drawer_for_salon(
 p_actor uuid,p_salon uuid,p_session uuid,p_counted integer,p_note text default null
) returns table(expected_closing integer,counted_closing integer,variance integer,closed_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare d public.cash_drawer_sessions%rowtype; v_in integer; v_out integer;
begin
 if p_counted is null or p_counted<0 or p_counted>10000000 or length(coalesce(p_note,''))>500 then raise exception 'invalid_cash_count'; end if;
 select * into d from public.cash_drawer_sessions where id=p_session and salon_id=p_salon for update;
 if not found or d.closed_at is not null then raise exception 'drawer_not_open'; end if;
 if not public.cash_actor_can_access_branch(p_actor,p_salon,d.branch_id,array['owner','admin','manager','receptionist']) then raise exception 'forbidden'; end if;
 select coalesce(sum(amount) filter(where direction='in'),0)::integer,
        coalesce(sum(amount) filter(where direction='out'),0)::integer into v_in,v_out
 from public.cash_drawer_entries where session_id=d.id;
 expected_closing:=d.opening_float+v_in-v_out;
 counted_closing:=p_counted;
 variance:=p_counted-expected_closing;
 closed_at:=now();
 update public.cash_drawer_sessions set closed_by=p_actor,closed_at=close_cash_drawer_for_salon.closed_at,
  expected_closing=close_cash_drawer_for_salon.expected_closing,counted_closing=close_cash_drawer_for_salon.counted_closing,
  variance=close_cash_drawer_for_salon.variance,closing_note=nullif(trim(p_note),'')
 where id=d.id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.drawer.closed','cash_drawer_session',d.id::text,
  jsonb_build_object('branch_id',d.branch_id,'expected',expected_closing,'counted',counted_closing,'variance',variance));
 return next;
end;
$$;

create or replace function public.request_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_payment uuid,p_reason text
) returns table(request_id uuid,status text,amount integer)
language plpgsql security definer set search_path=public as $$
declare p public.salon_payments%rowtype; v_role text; v_limit integer; v_existing uuid;
begin
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'invalid_refund_reason'; end if;
 select * into p from public.salon_payments where id=p_payment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if p.provider<>'cash' or p.status<>'succeeded' then raise exception 'cash_payment_not_refundable'; end if;
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if v_role='manager' and not public.cash_actor_can_access_branch(p_actor,p_salon,p.branch_id,array['manager']) then raise exception 'forbidden'; end if;
 if exists(select 1 from public.cash_refund_requests where payment_id=p.id and status='pending') then raise exception 'refund_already_pending'; end if;
 if v_role='manager' then
   v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
   if p.amount>v_limit then
     insert into public.cash_refund_requests(salon_id,branch_id,payment_id,amount,reason,requested_by)
     values(p_salon,p.branch_id,p.id,p.amount,trim(p_reason),p_actor) returning id,status,amount into request_id,status,amount;
     insert into public.notifications(user_id,salon_id,title,body)
       select m.user_id,p_salon,'Cash refund approval required','A manager requested approval for a cash refund of KES '||p.amount::text||'. Review the branch cash dashboard.'
       from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('owner','admin');
     insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
     values(p_actor,p_salon,'cash.refund.requested','cash_refund_request',request_id::text,
       jsonb_build_object('payment_id',p.id,'amount',p.amount,'branch_id',p.branch_id));
     return next; return;
   end if;
 end if;
 raise exception 'refund_requires_drawer_action';
end;
$$;

create or replace function public.complete_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_payment uuid,p_reason text,p_session uuid,p_reference text,p_cash_returned boolean
) returns void language plpgsql security definer set search_path=public as $$
declare p public.salon_payments%rowtype; d public.cash_drawer_sessions%rowtype; v_role text; v_limit integer; v_paid integer; v_deposit_due integer; v_balance integer;
begin
 if p_cash_returned is distinct from true then raise exception 'cash_return_confirmation_required'; end if;
 select * into p from public.salon_payments where id=p_payment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if v_role='manager' then
   if not public.cash_actor_can_access_branch(p_actor,p_salon,p.branch_id,array['manager']) then raise exception 'forbidden'; end if;
   v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
   if p.amount>v_limit then raise exception 'refund_limit_exceeded'; end if;
 end if;
 if p.provider<>'cash' or p.status<>'succeeded' then raise exception 'cash_payment_not_refundable'; end if;
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'invalid_refund_reason'; end if;
 select * into d from public.cash_drawer_sessions where id=p_session and salon_id=p_salon and branch_id=p.branch_id and closed_at is null for update;
 if not found then raise exception 'drawer_required'; end if;
 select d.opening_float+coalesce(sum(amount) filter(where direction='in'),0)-coalesce(sum(amount) filter(where direction='out'),0)
   into v_balance from public.cash_drawer_entries where session_id=d.id;
 if p.amount>v_balance then raise exception 'insufficient_drawer_cash'; end if;
 update public.salon_payments set status='refunded',refund_reason=trim(p_reason),
   refund_reference=coalesce(nullif(trim(p_reference),''),'CASH-REFUND-'||p.id::text),
   refunded_by=p_actor,refunded_at=now(),updated_at=now() where id=p.id;
 insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,payment_id,reference,note,created_by)
 values(p_salon,p.branch_id,d.id,'refund','out',p.amount,p.id,
   coalesce(nullif(trim(p_reference),''),'CASH-REFUND-'||p.id::text),trim(p_reason),p_actor);
 insert into public.notifications(user_id,salon_id,title,body)
 values(p.customer_id,p_salon,'Cash refund completed','A cash refund of KES '||p.amount::text||' was recorded. Reason: '||trim(p_reason)||'.');
 select coalesce(sum(amount),0)::integer into v_paid from public.salon_payments where salon_id=p_salon and appointment_id=p.appointment_id and status='succeeded';
 select case when deposit_waived_at is not null then 0 else greatest(1,ceil(price*greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)))/100.0)::integer) end
   into v_deposit_due from public.appointments where id=p.appointment_id and salon_id=p_salon;
 update public.appointments set payment_status=case when v_paid>=price then 'paid' when v_paid>=v_deposit_due then 'deposit_paid' when v_paid>0 then 'unpaid' else 'refunded' end,updated_at=now()
 where id=p.appointment_id and salon_id=p_salon;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.refund.completed','payment',p.id::text,
  jsonb_build_object('amount',p.amount,'branch_id',p.branch_id,'reason',p_reason,'session_id',d.id));
end;
$$;

create or replace function public.approve_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_session uuid,p_approved boolean,p_note text,p_cash_returned boolean
) returns void language plpgsql security definer set search_path=public as $$
declare r public.cash_refund_requests%rowtype;
begin
 if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
 select * into r from public.cash_refund_requests where id=p_request and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if r.status<>'pending' then raise exception 'refund_not_pending'; end if;
 if p_approved and p_cash_returned is distinct from true then raise exception 'cash_return_confirmation_required'; end if;
 if not p_approved then
   update public.cash_refund_requests set status='rejected',decided_by=p_actor,decided_at=now(),decision_note=left(coalesce(p_note,'Rejected by admin'),500) where id=r.id;
   insert into public.notifications(user_id,salon_id,title,body)
   values(r.requested_by,p_salon,'Cash refund request rejected','Your cash refund request was rejected. Note: '||coalesce(p_note,'No additional note.'));
   insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
   values(p_actor,p_salon,'cash.refund.rejected','cash_refund_request',r.id::text,jsonb_build_object('payment_id',r.payment_id,'note',p_note));
   return;
 end if;
 perform public.complete_cash_refund_for_salon(p_actor,p_salon,r.payment_id,r.reason,p_session,null,p_cash_returned);
 update public.cash_refund_requests set status='approved',decided_by=p_actor,decided_at=now(),
   decision_note=left(coalesce(p_note,'Approved and paid from branch cash drawer'),500),
   refund_reference='CASH-REFUND-'||r.payment_id::text where id=r.id;
 insert into public.notifications(user_id,salon_id,title,body)
 values(r.requested_by,p_salon,'Cash refund approved','Your cash refund request was approved and paid from the branch cash drawer.');
end;
$$;

create or replace function public.reconcile_branch_cash_day_for_salon(
 p_actor uuid,p_salon uuid,p_branch uuid,p_date date,p_counted integer,p_note text default null
) returns table(reconciliation_id uuid,expected_closing integer,variance integer)
language plpgsql security definer set search_path=public as $$
declare v_role text; v_opening integer; v_collections integer; v_expenses integer; v_refunds integer; v_last_count integer;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if not public.cash_actor_can_access_branch(p_actor,p_salon,p_branch,array['owner','admin','manager']) then raise exception 'forbidden'; end if;
 if exists(select 1 from public.cash_drawer_sessions where salon_id=p_salon and branch_id=p_branch and closed_at is null) then raise exception 'open_drawers_remain'; end if;
 if exists(select 1 from public.cash_day_reconciliations where salon_id=p_salon and branch_id=p_branch and business_date=p_date) then raise exception 'day_already_reconciled'; end if;
 select opening_float into v_opening from public.cash_drawer_sessions
  where salon_id=p_salon and branch_id=p_branch and (opened_at at time zone 'Africa/Nairobi')::date=p_date
  order by opened_at asc limit 1;
 select coalesce(sum(e.amount) filter(where e.entry_type='payment' and e.direction='in'),0)::integer,
        coalesce(sum(e.amount) filter(where e.entry_type='expense' and e.direction='out'),0)::integer,
        coalesce(sum(e.amount) filter(where e.entry_type='refund' and e.direction='out'),0)::integer
  into v_collections,v_expenses,v_refunds
  from public.cash_drawer_entries e join public.cash_drawer_sessions s on s.id=e.session_id
  where e.salon_id=p_salon and e.branch_id=p_branch and (e.created_at at time zone 'Africa/Nairobi')::date=p_date;
 select counted_closing into v_last_count from public.cash_drawer_sessions
  where salon_id=p_salon and branch_id=p_branch and (closed_at at time zone 'Africa/Nairobi')::date=p_date
  order by closed_at desc limit 1;
 if v_opening is null then raise exception 'no_cash_sessions_for_day'; end if;
 if p_counted is null or p_counted<0 or p_counted>10000000 then raise exception 'invalid_cash_count'; end if;
 expected_closing:=v_opening+v_collections-v_expenses-v_refunds;
 variance:=p_counted-expected_closing;
 insert into public.cash_day_reconciliations(salon_id,branch_id,business_date,opening_float,collections,expenses,refunds,
  expected_closing,counted_closing,variance,prepared_by,note)
 values(p_salon,p_branch,p_date,v_opening,v_collections,v_expenses,v_refunds,expected_closing,p_counted,variance,p_actor,left(p_note,500))
 returning id into reconciliation_id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.day.reconciled','cash_day_reconciliation',reconciliation_id::text,
  jsonb_build_object('branch_id',p_branch,'business_date',p_date,'expected',expected_closing,'counted',p_counted,'variance',variance,
   'last_shift_count',v_last_count));
 return next;
end;
$$;


-- Receptionists receive one active primary-branch assignment by default. They do not
-- receive manager permissions; all cash functions enforce their own role and branch scope.
create or replace function public.set_salon_member_role(
  p_actor uuid,p_salon uuid,p_user uuid,p_role text
) returns void language plpgsql security definer set search_path=public as $fn$
declare v_old text; v_actor_role text; v_branch uuid; v_other_memberships integer;
begin
  select role into v_actor_role from public.salon_memberships
  where user_id=p_actor and salon_id=p_salon and active;
  if coalesce(v_actor_role,'') not in ('owner','admin') then raise exception 'forbidden'; end if;
  if p_actor=p_user then raise exception 'cannot_change_self'; end if;
  if p_role not in ('customer','staff','receptionist','manager','admin') then raise exception 'invalid_role'; end if;
  if not exists(select 1 from public.profiles where id=p_user and deleted_at is null) then raise exception 'not_found'; end if;
  select role into v_old from public.salon_memberships where salon_id=p_salon and user_id=p_user for update;
  if not found and not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_user) then raise exception 'not_found'; end if;
  if v_actor_role='admin' and v_old in ('owner','admin') then raise exception 'authority_required'; end if;
  if v_actor_role='admin' and p_role='admin' then raise exception 'authority_required'; end if;
  if v_old in ('owner','admin') and p_role not in ('admin') and
    (select count(*) from public.salon_memberships where salon_id=p_salon and role in ('owner','admin') and active and user_id<>p_user)<1
    then raise exception 'last_admin'; end if;

  if p_role='customer' then
    delete from public.salon_memberships where salon_id=p_salon and user_id=p_user;
    delete from public.salon_branch_assignments where salon_id=p_salon and user_id=p_user;
    insert into public.salon_customers(salon_id,customer_id,active) values(p_salon,p_user,true)
      on conflict(salon_id,customer_id) do update set active=true;
    update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
  else
    delete from public.salon_customers where salon_id=p_salon and customer_id=p_user;
    insert into public.salon_memberships(salon_id,user_id,role,active) values(p_salon,p_user,p_role,true)
      on conflict(salon_id,user_id) do update set role=excluded.role,active=true;
    if p_role='staff' then
      select id into v_branch from public.salon_branches where salon_id=p_salon and is_primary and active;
      if exists(select 1 from public.staff_profiles where user_id=p_user and salon_id<>p_salon) then raise exception 'staff_identity_already_assigned'; end if;
      insert into public.staff_profiles(user_id,salon_id,branch_id,active) values(p_user,p_salon,v_branch,true)
        on conflict(user_id) do update set salon_id=excluded.salon_id,branch_id=excluded.branch_id,active=true;
      delete from public.salon_branch_assignments where salon_id=p_salon and user_id=p_user;
    elsif p_role='receptionist' then
      select id into v_branch from public.salon_branches where salon_id=p_salon and is_primary and active;
      if v_branch is null then raise exception 'branch_required'; end if;
      delete from public.salon_branch_assignments where salon_id=p_salon and user_id=p_user and branch_id<>v_branch;
      insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active)
        values(p_salon,v_branch,p_user,p_actor,true)
        on conflict(salon_id,branch_id,user_id) do update set active=true,assigned_by=p_actor;
      update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
    elsif v_old='staff' then
      update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
    end if;
  end if;
  select count(*) into v_other_memberships from public.salon_memberships where user_id=p_user and active and salon_id<>p_salon;
  if v_other_memberships=0 then update public.profiles set role=p_role where id=p_user; end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'membership.role','membership',p_user::text,jsonb_build_object('from',v_old,'to',p_role));
end;
$fn$;
revoke all on function public.set_salon_member_role(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_salon_member_role(uuid,uuid,uuid,text) to service_role;

-- A partially paid cash deposit is not a secured booking. Its temporary slot hold
-- still expires when the configured deadline passes and no provider payment is pending.
create or replace function public.expire_unpaid_appointment_holds(
 p_actor uuid,p_salon uuid,p_branch uuid
) returns integer language plpgsql security definer set search_path=public as $fn$
declare v_count integer:=0; v_expired record; v_hold_minutes integer; v_deposit_percent integer; v_role text; v_partial_cash integer;
begin
  if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then
    raise exception 'forbidden';
  end if;
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  if v_role in ('owner','admin') then
    if p_branch is not null and not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then
      raise exception 'branch_not_found';
    end if;
  elsif v_role in ('manager','receptionist') then
    if p_branch is null or not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active) then
      raise exception 'forbidden';
    end if;
  elsif exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active) then
    if p_branch is null or not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then
      raise exception 'forbidden';
    end if;
  else
    raise exception 'forbidden';
  end if;

  v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  for v_expired in
    update public.appointments a set status='cancelled',updated_at=now()
    where a.salon_id=p_salon and (p_branch is null or a.branch_id=p_branch)
      and a.status='pending' and a.payment_status='unpaid'
      and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now()
      and not exists(select 1 from public.salon_payments p where p.salon_id=a.salon_id
        and p.appointment_id=a.id and p.status in ('initiating','pending'))
    returning a.id,a.customer_id,a.branch_id
  loop
    v_count:=v_count+1;
    select coalesce(sum(amount),0)::integer into v_partial_cash from public.salon_payments
      where salon_id=p_salon and appointment_id=v_expired.id and provider='cash' and status='succeeded';
    insert into public.notifications(user_id,salon_id,title,body)
    values(v_expired.customer_id,p_salon,'Booking hold expired',
      case when v_partial_cash>0 then 'Your booking was released because the required '||v_deposit_percent::text
        ||'% deposit was not completed within '||v_hold_minutes::text||' minutes. Your partial cash payment of KES '
        ||v_partial_cash::text||' remains recorded. Contact the branch to arrange a refund or rebooking.'
      else 'Your booking was released because the '||v_deposit_percent::text
        ||'% deposit was not received within '||v_hold_minutes::text||' minutes.' end);
    if v_partial_cash>0 then
      insert into public.notifications(user_id,salon_id,title,body)
      select m.user_id,p_salon,'Expired booking has partial cash','Booking '||v_expired.id::text||' expired with KES '
        ||v_partial_cash::text||' in partial cash deposits. Review the payment history and arrange the appropriate refund or rebooking.'
      from public.salon_memberships m
      where m.salon_id=p_salon and m.active and (m.role in ('owner','admin') or
        (m.role='manager' and exists(select 1 from public.salon_branch_assignments ba
          where ba.salon_id=p_salon and ba.user_id=m.user_id and ba.branch_id=v_expired.branch_id and ba.active)));
    end if;
    insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
    values(p_actor,p_salon,'appointment.payment_hold_expired','appointment',v_expired.id::text);
  end loop;
  return v_count;
end;
$fn$;
revoke all on function public.expire_unpaid_appointment_holds(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_unpaid_appointment_holds(uuid,uuid,uuid) to service_role;

-- Legacy two-argument callers are limited to global owner/admin maintenance.
create or replace function public.expire_unpaid_appointment_holds(p_actor uuid,p_salon uuid)
returns integer language plpgsql security definer set search_path=public as $fn$
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'branch_required'; end if;
  return public.expire_unpaid_appointment_holds(p_actor,p_salon,null);
end;
$fn$;
revoke all on function public.expire_unpaid_appointment_holds(uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_unpaid_appointment_holds(uuid,uuid) to service_role; 0054: branch cash operations, cashier authority, receipts and reconciliation.
-- Commit for local testing only. Do not apply to the connected hosted database yet.
begin;

-- Receptionists are salon-scoped cash operators, not stylists or managers.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['customer','staff','receptionist','manager','admin']::text[]));
alter table public.salon_memberships drop constraint if exists salon_memberships_role_check;
alter table public.salon_memberships add constraint salon_memberships_role_check
  check (role = any (array['owner','admin','manager','receptionist','staff']::text[]));

alter table public.salon_payments
  add column if not exists payment_kind text,
  add column if not exists amount_received integer,
  add column if not exists change_due integer not null default 0,
  add column if not exists receipt_number text,
  add column if not exists collected_by uuid references public.profiles(id),
  add column if not exists cash_drawer_session_id uuid;
alter table public.salon_payments add constraint salon_payments_payment_kind_check
  check (payment_kind is null or payment_kind in ('deposit','balance','full'));
alter table public.salon_payments add constraint salon_payments_cash_amounts_check
  check ((amount_received is null or amount_received >= amount) and change_due >= 0
    and (amount_received is null or amount_received - amount = change_due));
create unique index if not exists salon_payments_receipt_number_uq
  on public.salon_payments(receipt_number) where receipt_number is not null;

create table if not exists public.cash_drawer_sessions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  opened_by uuid not null references public.profiles(id),
  opened_at timestamptz not null default now(),
  opening_float integer not null check (opening_float >= 0),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  expected_closing integer,
  counted_closing integer,
  variance integer,
  closing_note text,
  created_at timestamptz not null default now(),
  constraint cash_drawer_session_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint cash_drawer_session_close_check check (
    (closed_at is null and closed_by is null and expected_closing is null and counted_closing is null and variance is null)
    or (closed_at is not null and closed_by is not null and expected_closing is not null
      and counted_closing is not null and variance = counted_closing - expected_closing)
  )
);
create unique index if not exists cash_drawer_one_open_per_branch
  on public.cash_drawer_sessions(salon_id,branch_id) where closed_at is null;
create index if not exists cash_drawer_sessions_branch_date
  on public.cash_drawer_sessions(salon_id,branch_id,opened_at desc);

alter table public.salon_payments add constraint salon_payments_cash_drawer_session_fk foreign key (cash_drawer_session_id) references public.cash_drawer_sessions(id) on delete restrict;

create table if not exists public.cash_drawer_entries (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  session_id uuid not null references public.cash_drawer_sessions(id) on delete restrict,
  entry_type text not null check (entry_type in ('payment','expense','refund','cash_drop','adjustment')),
  direction text not null check (direction in ('in','out')),
  amount integer not null check (amount > 0),
  payment_id uuid references public.salon_payments(id) on delete restrict,
  reference text,
  category text,
  note text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint cash_drawer_entry_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id)
);
create index if not exists cash_drawer_entries_session_date
  on public.cash_drawer_entries(session_id,created_at);
create unique index if not exists cash_drawer_entry_payment_uq
  on public.cash_drawer_entries(payment_id) where payment_id is not null and entry_type='payment';

create table if not exists public.cash_refund_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  payment_id uuid not null references public.salon_payments(id) on delete restrict,
  amount integer not null check (amount > 0),
  reason text not null check (length(trim(reason)) between 5 and 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles(id),
  decided_by uuid references public.profiles(id),
  decision_note text,
  refund_reference text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint cash_refund_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint cash_refund_no_self_approval check (decided_by is null or decided_by<>requested_by)
);
create index if not exists cash_refund_inbox_idx
  on public.cash_refund_requests(salon_id,status,created_at desc);

create table if not exists public.cash_day_reconciliations (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  business_date date not null,
  opening_float integer not null,
  collections integer not null,
  expenses integer not null,
  refunds integer not null,
  expected_closing integer not null,
  counted_closing integer not null,
  variance integer not null,
  prepared_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  note text,
  constraint cash_day_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint cash_day_unique unique (salon_id,branch_id,business_date),
  constraint cash_day_variance_check check (variance=counted_closing-expected_closing)
);
create index if not exists cash_day_reconciliation_date
  on public.cash_day_reconciliations(salon_id,branch_id,business_date desc);

alter table public.cash_drawer_sessions enable row level security;
alter table public.cash_drawer_entries enable row level security;
alter table public.cash_refund_requests enable row level security;
alter table public.cash_day_reconciliations enable row level security;
revoke all on public.cash_drawer_sessions,public.cash_drawer_entries,public.cash_refund_requests,public.cash_day_reconciliations from public,anon,authenticated;
grant all on public.cash_drawer_sessions,public.cash_drawer_entries,public.cash_refund_requests,public.cash_day_reconciliations to service_role;

create or replace function public.cash_actor_can_access_branch(p_actor uuid,p_salon uuid,p_branch uuid,p_roles text[])
returns boolean language sql stable security definer set search_path=public as $$
  select exists(
    select 1 from public.salon_memberships m
    join public.profiles p on p.id=m.user_id
    where m.salon_id=p_salon and m.user_id=p_actor and m.active
      and p.suspended_at is null and p.deleted_at is null
      and m.role=any(p_roles)
      and (
        m.role in ('owner','admin')
        or exists(select 1 from public.salon_branch_assignments ba
          where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=p_branch and ba.active)
      )
  );
$$;

create or replace function public.open_cash_drawer_for_salon(
  p_actor uuid,p_salon uuid,p_branch uuid,p_opening_float integer
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if p_opening_float is null or p_opening_float<0 then raise exception 'invalid_opening_float'; end if;
  if not public.cash_actor_can_access_branch(p_actor,p_salon,p_branch,array['owner','admin','manager','receptionist']) then
    raise exception 'forbidden';
  end if;
  insert into public.cash_drawer_sessions(salon_id,branch_id,opened_by,opening_float)
  values(p_salon,p_branch,p_actor,p_opening_float) returning id into v_id;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'cash.drawer.opened','cash_drawer_session',v_id::text,
    jsonb_build_object('branch_id',p_branch,'opening_float',p_opening_float));
  return v_id;
exception when unique_violation then raise exception 'drawer_already_open';
end;
$$;

create or replace function public.record_cash_payment_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_session uuid,p_amount_received integer,p_idempotency_key text,p_confirmed boolean
) returns table(payment_id uuid,amount_applied integer,amount_received integer,change_due integer,
  receipt_number text,payment_status text,appointment_status text)
language plpgsql security definer set search_path=public as $$
declare
  a public.appointments%rowtype;
  v_drawer public.cash_drawer_sessions%rowtype;
  v_percent integer;
  v_deposit_due integer;
  v_paid integer;
  v_apply integer;
  v_change integer;
  v_receipt text;
  v_existing public.salon_payments%rowtype;
begin
  if p_confirmed is distinct from true then raise exception 'physical_cash_confirmation_required'; end if;
  if p_amount_received is null or p_amount_received<1 or p_amount_received>1000000 then raise exception 'invalid_cash_amount'; end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then raise exception 'invalid_idempotency_key'; end if;
  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if not public.cash_actor_can_access_branch(p_actor,p_salon,a.branch_id,array['owner','admin','manager','receptionist']) then raise exception 'forbidden'; end if;
  if a.status not in ('pending','confirmed','arrived','waiting','in_service') then raise exception 'appointment_not_payable'; end if;
  select * into v_existing from public.salon_payments
   where salon_id=p_salon and appointment_id=a.id and customer_id=a.customer_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.provider<>'cash' or coalesce(v_existing.amount_received,v_existing.amount)<>p_amount_received then raise exception 'idempotency_key_conflict'; end if;
    return query select v_existing.id,v_existing.amount,coalesce(v_existing.amount_received,v_existing.amount),
      v_existing.change_due,v_existing.receipt_number,a.payment_status,a.status;
    return;
  end if;
  select * into v_drawer from public.cash_drawer_sessions
   where id=p_session and salon_id=p_salon and branch_id=a.branch_id and closed_at is null for update;
  if not found then raise exception 'drawer_required'; end if;
  v_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  select coalesce(sum(amount),0)::integer into v_paid from public.salon_payments
   where salon_id=p_salon and appointment_id=a.id and status='succeeded';
  if a.payment_status='paid' or v_paid>=a.price then raise exception 'already_paid'; end if;
  v_deposit_due:=greatest(1,ceil(a.price*v_percent/100.0)::integer);
  if a.payment_status='unpaid' and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now() then
    raise exception 'appointment_hold_expired';
  end if;
  if a.payment_status='unpaid' and a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status='unpaid' and v_paid>=v_deposit_due then raise exception 'deposit_already_satisfied'; end if;
  if a.payment_status='deposit_paid' and v_paid< v_deposit_due then raise exception 'deposit_required'; end if;
  v_apply:=least(p_amount_received,greatest(0,a.price-v_paid));
  if v_apply<1 then raise exception 'already_paid'; end if;
  v_change:=p_amount_received-v_apply;
  v_receipt:='LIL-CASH-'||to_char(now() at time zone 'Africa/Nairobi','YYMMDD')||'-'||lpad(nextval('public.cash_receipt_seq')::text,6,'0');
  insert into public.salon_payments(
    salon_id,branch_id,appointment_id,customer_id,provider,currency,amount,status,idempotency_key,
    completed_at,payment_kind,amount_received,change_due,receipt_number,collected_by,cash_drawer_session_id
  ) values(
    p_salon,a.branch_id,a.id,a.customer_id,'cash','KES',v_apply,'succeeded',p_idempotency_key,
    now(),case when a.payment_status='unpaid' then 'deposit' when v_paid+v_apply>=a.price then 'balance' else 'balance' end,
    p_amount_received,v_change,v_receipt,p_actor,p_session
  ) returning id into payment_id;
  insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,payment_id,reference,note,created_by)
  values(p_salon,a.branch_id,p_session,'payment','in',v_apply,payment_id,v_receipt,
    'Cash payment applied after change returned',p_actor);
  amount_applied:=v_apply; amount_received:=p_amount_received; change_due:=v_change; receipt_number:=v_receipt;
  payment_status:=case when v_paid+v_apply>=a.price then 'paid' when v_paid+v_apply>=v_deposit_due then 'deposit_paid' else 'unpaid' end;
  appointment_status:=case when payment_status='unpaid' then a.status when a.status='pending' then 'confirmed' else a.status end;
  update public.appointments set payment_status=record_cash_payment_for_salon.payment_status,
    status=record_cash_payment_for_salon.appointment_status,
    payment_hold_expires_at=case when record_cash_payment_for_salon.payment_status='unpaid' then payment_hold_expires_at else null end,
    updated_at=now() where id=a.id and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Cash payment received',
    'We received KES '||v_apply::text||' in cash. Receipt: '||v_receipt||
    case when v_change>0 then '. Change returned: KES '||v_change::text else '' end);
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.staff_id,p_salon,'Booking deposit received','Cash payment has been recorded for an appointment assigned to you.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'payment.cash.received','payment',payment_id::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'amount_applied',v_apply,
      'amount_received',p_amount_received,'change_due',v_change,'receipt_number',v_receipt,'drawer_session_id',p_session,'physical_cash_confirmed',true));
  return next;
end;
$$;

create or replace function public.add_cash_expense_for_salon(
 p_actor uuid,p_salon uuid,p_session uuid,p_amount integer,p_category text,p_note text
) returns uuid language plpgsql security definer set search_path=public as $$
declare d public.cash_drawer_sessions%rowtype; v_id uuid;
begin
 if p_amount is null or p_amount<1 or p_amount>1000000 or length(trim(coalesce(p_category,'')))<2
   or length(p_category)>80 or length(trim(coalesce(p_note,'')))<3 or length(p_note)>500 then raise exception 'invalid_expense'; end if;
 select * into d from public.cash_drawer_sessions where id=p_session and salon_id=p_salon and closed_at is null for update;
 if not found then raise exception 'drawer_required'; end if;
 if not public.cash_actor_can_access_branch(p_actor,p_salon,d.branch_id,array['owner','admin','manager','receptionist']) then raise exception 'forbidden'; end if;
 insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,category,note,created_by)
 values(p_salon,d.branch_id,d.id,'expense','out',p_amount,trim(p_category),trim(p_note),p_actor) returning id into v_id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.expense.recorded','cash_drawer_entry',v_id::text,
  jsonb_build_object('branch_id',d.branch_id,'amount',p_amount,'category',p_category));
 return v_id;
end;
$$;

create or replace function public.close_cash_drawer_for_salon(
 p_actor uuid,p_salon uuid,p_session uuid,p_counted integer,p_note text default null
) returns table(expected_closing integer,counted_closing integer,variance integer,closed_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare d public.cash_drawer_sessions%rowtype; v_in integer; v_out integer;
begin
 if p_counted is null or p_counted<0 or p_counted>10000000 or length(coalesce(p_note,''))>500 then raise exception 'invalid_cash_count'; end if;
 select * into d from public.cash_drawer_sessions where id=p_session and salon_id=p_salon for update;
 if not found or d.closed_at is not null then raise exception 'drawer_not_open'; end if;
 if not public.cash_actor_can_access_branch(p_actor,p_salon,d.branch_id,array['owner','admin','manager','receptionist']) then raise exception 'forbidden'; end if;
 select coalesce(sum(amount) filter(where direction='in'),0)::integer,
        coalesce(sum(amount) filter(where direction='out'),0)::integer into v_in,v_out
 from public.cash_drawer_entries where session_id=d.id;
 expected_closing:=d.opening_float+v_in-v_out;
 counted_closing:=p_counted;
 variance:=p_counted-expected_closing;
 closed_at:=now();
 update public.cash_drawer_sessions set closed_by=p_actor,closed_at=close_cash_drawer_for_salon.closed_at,
  expected_closing=close_cash_drawer_for_salon.expected_closing,counted_closing=close_cash_drawer_for_salon.counted_closing,
  variance=close_cash_drawer_for_salon.variance,closing_note=nullif(trim(p_note),'')
 where id=d.id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.drawer.closed','cash_drawer_session',d.id::text,
  jsonb_build_object('branch_id',d.branch_id,'expected',expected_closing,'counted',counted_closing,'variance',variance));
 return next;
end;
$$;

create or replace function public.request_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_payment uuid,p_reason text
) returns table(request_id uuid,status text,amount integer)
language plpgsql security definer set search_path=public as $$
declare p public.salon_payments%rowtype; v_role text; v_limit integer; v_existing uuid;
begin
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'invalid_refund_reason'; end if;
 select * into p from public.salon_payments where id=p_payment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if p.provider<>'cash' or p.status<>'succeeded' then raise exception 'cash_payment_not_refundable'; end if;
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if v_role='manager' and not public.cash_actor_can_access_branch(p_actor,p_salon,p.branch_id,array['manager']) then raise exception 'forbidden'; end if;
 if exists(select 1 from public.cash_refund_requests where payment_id=p.id and status='pending') then raise exception 'refund_already_pending'; end if;
 if v_role='manager' then
   v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
   if p.amount>v_limit then
     insert into public.cash_refund_requests(salon_id,branch_id,payment_id,amount,reason,requested_by)
     values(p_salon,p.branch_id,p.id,p.amount,trim(p_reason),p_actor) returning id,status,amount into request_id,status,amount;
     insert into public.notifications(user_id,salon_id,title,body)
       select m.user_id,p_salon,'Cash refund approval required','A manager requested approval for a cash refund of KES '||p.amount::text||'. Review the branch cash dashboard.'
       from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('owner','admin');
     insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
     values(p_actor,p_salon,'cash.refund.requested','cash_refund_request',request_id::text,
       jsonb_build_object('payment_id',p.id,'amount',p.amount,'branch_id',p.branch_id));
     return next; return;
   end if;
 end if;
 raise exception 'refund_requires_drawer_action';
end;
$$;

create or replace function public.complete_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_payment uuid,p_reason text,p_session uuid,p_reference text,p_cash_returned boolean
) returns void language plpgsql security definer set search_path=public as $$
declare p public.salon_payments%rowtype; d public.cash_drawer_sessions%rowtype; v_role text; v_limit integer; v_paid integer; v_deposit_due integer;
begin
 if p_cash_returned is distinct from true then raise exception 'cash_return_confirmation_required'; end if;
 select * into p from public.salon_payments where id=p_payment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if v_role='manager' then
   if not public.cash_actor_can_access_branch(p_actor,p_salon,p.branch_id,array['manager']) then raise exception 'forbidden'; end if;
   v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
   if p.amount>v_limit then raise exception 'refund_limit_exceeded'; end if;
 end if;
 if p.provider<>'cash' or p.status<>'succeeded' then raise exception 'cash_payment_not_refundable'; end if;
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'invalid_refund_reason'; end if;
 select * into d from public.cash_drawer_sessions where id=p_session and salon_id=p_salon and branch_id=p.branch_id and closed_at is null for update;
 if not found then raise exception 'drawer_required'; end if;
 update public.salon_payments set status='refunded',refund_reason=trim(p_reason),
   refund_reference=coalesce(nullif(trim(p_reference),''),'CASH-REFUND-'||p.id::text),
   refunded_by=p_actor,refunded_at=now(),updated_at=now() where id=p.id;
 insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,payment_id,reference,note,created_by)
 values(p_salon,p.branch_id,d.id,'refund','out',p.amount,p.id,
   coalesce(nullif(trim(p_reference),''),'CASH-REFUND-'||p.id::text),trim(p_reason),p_actor);
 select coalesce(sum(amount),0)::integer into v_paid from public.salon_payments where salon_id=p_salon and appointment_id=p.appointment_id and status='succeeded';
 select greatest(1,ceil(price*greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)))/100.0)::integer)
   into v_deposit_due from public.appointments where id=p.appointment_id and salon_id=p_salon;
 update public.appointments set payment_status=case when v_paid>=price then 'paid' when v_paid>=v_deposit_due then 'deposit_paid' when v_paid>0 then 'unpaid' else 'refunded' end,updated_at=now()
 where id=p.appointment_id and salon_id=p_salon;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.refund.completed','payment',p.id::text,
  jsonb_build_object('amount',p.amount,'branch_id',p.branch_id,'reason',p_reason,'session_id',d.id));
end;
$$;

create or replace function public.approve_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_session uuid,p_approved boolean,p_note text,p_cash_returned boolean
) returns void language plpgsql security definer set search_path=public as $$
declare r public.cash_refund_requests%rowtype;
begin
 if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
 select * into r from public.cash_refund_requests where id=p_request and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if r.status<>'pending' then raise exception 'refund_not_pending'; end if;
 if p_approved and p_cash_returned is distinct from true then raise exception 'cash_return_confirmation_required'; end if;
 if not p_approved then
   update public.cash_refund_requests set status='rejected',decided_by=p_actor,decided_at=now(),decision_note=left(coalesce(p_note,'Rejected by admin'),500) where id=r.id;
   insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
   values(p_actor,p_salon,'cash.refund.rejected','cash_refund_request',r.id::text,jsonb_build_object('payment_id',r.payment_id,'note',p_note));
   return;
 end if;
 perform public.complete_cash_refund_for_salon(p_actor,p_salon,r.payment_id,r.reason,p_session,null,p_cash_returned);
 update public.cash_refund_requests set status='approved',decided_by=p_actor,decided_at=now(),
   decision_note=left(coalesce(p_note,'Approved and paid from branch cash drawer'),500),
   refund_reference='CASH-REFUND-'||r.payment_id::text where id=r.id;
end;
$$;

create or replace function public.reconcile_branch_cash_day_for_salon(
 p_actor uuid,p_salon uuid,p_branch uuid,p_date date,p_counted integer,p_note text default null
) returns table(reconciliation_id uuid,expected_closing integer,variance integer)
language plpgsql security definer set search_path=public as $$
declare v_role text; v_opening integer; v_collections integer; v_expenses integer; v_refunds integer; v_last_count integer;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if not public.cash_actor_can_access_branch(p_actor,p_salon,p_branch,array['owner','admin','manager']) then raise exception 'forbidden'; end if;
 if exists(select 1 from public.cash_drawer_sessions where salon_id=p_salon and branch_id=p_branch and closed_at is null) then raise exception 'open_drawers_remain'; end if;
 if exists(select 1 from public.cash_day_reconciliations where salon_id=p_salon and branch_id=p_branch and business_date=p_date) then raise exception 'day_already_reconciled'; end if;
 select opening_float into v_opening from public.cash_drawer_sessions
  where salon_id=p_salon and branch_id=p_branch and (opened_at at time zone 'Africa/Nairobi')::date=p_date
  order by opened_at asc limit 1;
 select coalesce(sum(e.amount) filter(where e.entry_type='payment' and e.direction='in'),0)::integer,
        coalesce(sum(e.amount) filter(where e.entry_type='expense' and e.direction='out'),0)::integer,
        coalesce(sum(e.amount) filter(where e.entry_type='refund' and e.direction='out'),0)::integer
  into v_collections,v_expenses,v_refunds
  from public.cash_drawer_entries e join public.cash_drawer_sessions s on s.id=e.session_id
  where e.salon_id=p_salon and e.branch_id=p_branch and (e.created_at at time zone 'Africa/Nairobi')::date=p_date;
 select counted_closing into v_last_count from public.cash_drawer_sessions
  where salon_id=p_salon and branch_id=p_branch and (closed_at at time zone 'Africa/Nairobi')::date=p_date
  order by closed_at desc limit 1;
 if v_opening is null then raise exception 'no_cash_sessions_for_day'; end if;
 if p_counted is null or p_counted<0 or p_counted>10000000 then raise exception 'invalid_cash_count'; end if;
 expected_closing:=v_opening+v_collections-v_expenses-v_refunds;
 variance:=p_counted-expected_closing;
 insert into public.cash_day_reconciliations(salon_id,branch_id,business_date,opening_float,collections,expenses,refunds,
  expected_closing,counted_closing,variance,prepared_by,note)
 values(p_salon,p_branch,p_date,v_opening,v_collections,v_expenses,v_refunds,expected_closing,p_counted,variance,p_actor,left(p_note,500))
 returning id into reconciliation_id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'cash.day.reconciled','cash_day_reconciliation',reconciliation_id::text,
  jsonb_build_object('branch_id',p_branch,'business_date',p_date,'expected',expected_closing,'counted',p_counted,'variance',variance,
   'last_shift_count',v_last_count));
 return next;
end;
$$;


-- Receptionists receive one active primary-branch assignment by default. They do not
-- receive manager permissions; all cash functions enforce their own role and branch scope.
create or replace function public.set_salon_member_role(
  p_actor uuid,p_salon uuid,p_user uuid,p_role text
) returns void language plpgsql security definer set search_path=public as $fn$
declare v_old text; v_actor_role text; v_branch uuid; v_other_memberships integer;
begin
  select role into v_actor_role from public.salon_memberships
  where user_id=p_actor and salon_id=p_salon and active;
  if coalesce(v_actor_role,'') not in ('owner','admin') then raise exception 'forbidden'; end if;
  if p_actor=p_user then raise exception 'cannot_change_self'; end if;
  if p_role not in ('customer','staff','receptionist','manager','admin') then raise exception 'invalid_role'; end if;
  if not exists(select 1 from public.profiles where id=p_user and deleted_at is null) then raise exception 'not_found'; end if;
  select role into v_old from public.salon_memberships where salon_id=p_salon and user_id=p_user for update;
  if not found and not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_user) then raise exception 'not_found'; end if;
  if v_actor_role='admin' and v_old in ('owner','admin') then raise exception 'authority_required'; end if;
  if v_actor_role='admin' and p_role='admin' then raise exception 'authority_required'; end if;
  if v_old in ('owner','admin') and p_role not in ('admin') and
    (select count(*) from public.salon_memberships where salon_id=p_salon and role in ('owner','admin') and active and user_id<>p_user)<1
    then raise exception 'last_admin'; end if;

  if p_role='customer' then
    delete from public.salon_memberships where salon_id=p_salon and user_id=p_user;
    delete from public.salon_branch_assignments where salon_id=p_salon and user_id=p_user;
    insert into public.salon_customers(salon_id,customer_id,active) values(p_salon,p_user,true)
      on conflict(salon_id,customer_id) do update set active=true;
    update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
  else
    delete from public.salon_customers where salon_id=p_salon and customer_id=p_user;
    insert into public.salon_memberships(salon_id,user_id,role,active) values(p_salon,p_user,p_role,true)
      on conflict(salon_id,user_id) do update set role=excluded.role,active=true;
    if p_role='staff' then
      select id into v_branch from public.salon_branches where salon_id=p_salon and is_primary and active;
      if exists(select 1 from public.staff_profiles where user_id=p_user and salon_id<>p_salon) then raise exception 'staff_identity_already_assigned'; end if;
      insert into public.staff_profiles(user_id,salon_id,branch_id,active) values(p_user,p_salon,v_branch,true)
        on conflict(user_id) do update set salon_id=excluded.salon_id,branch_id=excluded.branch_id,active=true;
      delete from public.salon_branch_assignments where salon_id=p_salon and user_id=p_user;
    elsif p_role='receptionist' then
      select id into v_branch from public.salon_branches where salon_id=p_salon and is_primary and active;
      if v_branch is null then raise exception 'branch_required'; end if;
      delete from public.salon_branch_assignments where salon_id=p_salon and user_id=p_user and branch_id<>v_branch;
      insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active)
        values(p_salon,v_branch,p_user,p_actor,true)
        on conflict(salon_id,branch_id,user_id) do update set active=true,assigned_by=p_actor;
      update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
    elsif v_old='staff' then
      update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
    end if;
  end if;
  select count(*) into v_other_memberships from public.salon_memberships where user_id=p_user and active and salon_id<>p_salon;
  if v_other_memberships=0 then update public.profiles set role=p_role where id=p_user; end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'membership.role','membership',p_user::text,jsonb_build_object('from',v_old,'to',p_role));
end;
$fn$;
revoke all on function public.set_salon_member_role(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_salon_member_role(uuid,uuid,uuid,text) to service_role;

-- A partially paid cash deposit is not a secured booking. Its temporary slot hold
-- still expires when the configured deadline passes and no provider payment is pending.
create or replace function public.expire_unpaid_appointment_holds(p_actor uuid,p_salon uuid)
returns integer language plpgsql security definer set search_path=public as $fn$
declare v_count integer:=0; v_expired record; v_hold_minutes integer; v_deposit_percent integer;
begin
  if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null)
    or not (
      exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active)
      or public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','receptionist','staff'])
    ) then raise exception 'forbidden'; end if;
  v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  for v_expired in
    update public.appointments a set status='cancelled',updated_at=now()
    where a.salon_id=p_salon and a.status='pending' and a.payment_status='unpaid'
      and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now()
      and not exists(select 1 from public.salon_payments p where p.salon_id=a.salon_id
        and p.appointment_id=a.id and p.status in ('initiating','pending'))
    returning a.id,a.customer_id
  loop
    v_count:=v_count+1;
    insert into public.notifications(user_id,salon_id,title,body)
    values(v_expired.customer_id,p_salon,'Booking hold expired',
      'Your booking was released because the '||v_deposit_percent::text
      ||'% deposit was not received within '||v_hold_minutes::text||' minutes.');
    insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
    values(p_actor,p_salon,'appointment.payment_hold_expired','appointment',v_expired.id::text);
  end loop;
  return v_count;
end;
$fn$;
revoke all on function public.expire_unpaid_appointment_holds(uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_unpaid_appointment_holds(uuid,uuid) to service_role;


-- Cash refunds must use the branch drawer workflow so the till ledger cannot be bypassed.
create or replace function public.record_salon_payment_refund(
 p_actor uuid,p_salon uuid,p_payment_id uuid,p_reason text,p_refund_reference text
) returns void language plpgsql security definer set search_path=public as $function$
declare v_payment public.salon_payments%rowtype; v_role text; v_limit integer; v_paid integer; v_refunded boolean; v_deposit_due integer;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 select * into v_payment from public.salon_payments where id=p_payment_id and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if v_payment.provider='cash' then raise exception 'cash_refund_requires_drawer'; end if;
 if v_role='manager' then
   if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=v_payment.branch_id and active) then raise exception 'forbidden'; end if;
   v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
   if v_payment.amount>v_limit then raise exception 'refund_limit_exceeded'; end if;
 end if;
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500
   or length(trim(coalesce(p_refund_reference,'')))<3 or length(p_refund_reference)>100 then raise exception 'invalid_refund_details'; end if;
 if v_payment.status='refunded' then return; end if;
 if v_payment.status<>'succeeded' then raise exception 'payment_not_refundable'; end if;
 update public.salon_payments set status='refunded',refund_reason=trim(p_reason),
   refund_reference=trim(p_refund_reference),refunded_by=p_actor,refunded_at=now(),updated_at=now()
 where id=v_payment.id;
 select coalesce(sum(sp.amount),0)::integer into v_paid from public.salon_payments sp
 where sp.salon_id=p_salon and sp.appointment_id=v_payment.appointment_id and sp.status='succeeded';
 select exists(select 1 from public.salon_payments where salon_id=p_salon and appointment_id=v_payment.appointment_id and status='refunded') into v_refunded;
 select case when deposit_waived_at is not null then 0 else greatest(1,ceil(price*greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)))/100.0)::integer) end
   into v_deposit_due from public.appointments where id=v_payment.appointment_id and salon_id=p_salon;
 update public.appointments set payment_status=case when v_paid>=price then 'paid' when v_paid>=v_deposit_due then 'deposit_paid' when v_paid>0 then 'unpaid' when v_refunded then 'refunded' else 'unpaid' end,
   updated_at=now() where id=v_payment.appointment_id and salon_id=p_salon;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'payment.refund.recorded','payment',v_payment.id::text,
  jsonb_build_object('appointment_id',v_payment.appointment_id,'amount',v_payment.amount,'reason',p_reason,'refund_reference',p_refund_reference,'actor_role',v_role));
end;
$function$;
revoke all on function public.record_salon_payment_refund(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_salon_payment_refund(uuid,uuid,uuid,text,text) to service_role;


-- Walk-in bookings are created by reception/management on behalf of a customer.
-- They use the same deposit percentage and expiry hold as online bookings, but may
-- start immediately when the selected stylist is actually on shift and free.
create or replace function public.book_walk_in_appointment_for_salon(
 p_actor uuid,p_salon uuid,p_branch uuid,p_customer uuid,p_service uuid,p_staff uuid,
 p_start timestamptz,p_notes text,p_key text
) returns uuid language plpgsql security definer set search_path=public as $fn$
declare
 v_role text; v_service public.salon_services%rowtype; v_id uuid; v_existing public.appointments%rowtype;
 v_hold integer; v_local_start timestamp; v_local_end timestamp;
begin
 select role into v_role from public.salon_memberships
 where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager','receptionist') then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
 if v_role in ('manager','receptionist') and not exists(
   select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active
 ) then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then raise exception 'branch_not_found'; end if;
 if not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'customer_not_found'; end if;
 if length(coalesce(p_key,''))<8 or length(p_key)>100 then raise exception 'invalid_idempotency_key'; end if;
 select * into v_existing from public.appointments where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
 if found then
   if v_existing.service_id<>p_service or v_existing.staff_id<>p_staff or v_existing.starts_at<>p_start then raise exception 'idempotency_key_conflict'; end if;
   return v_existing.id;
 end if;
 select * into v_service from public.salon_services
 where id=p_service and salon_id=p_salon and branch_id=p_branch and active and deleted_at is null;
 if not found then raise exception 'service_unavailable'; end if;
 if not exists(
   select 1 from public.staff_profiles sp
   join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id and sm.active and sm.role='staff'
   join public.staff_services ss on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id and ss.service_id=p_service
   where sp.salon_id=p_salon and sp.branch_id=p_branch and sp.user_id=p_staff and sp.active
 ) then raise exception 'stylist_unavailable'; end if;
 if p_start<now()-interval '5 minutes' or p_start>now()+interval '2 hours' then raise exception 'walk_in_time_invalid'; end if;
 v_local_start:=p_start at time zone 'Africa/Nairobi';
 v_local_end:=v_local_start+make_interval(mins=>v_service.duration_min);
 if not exists(
   select 1 from public.staff_hours h
   where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
     and h.weekday=extract(dow from v_local_start)::integer
     and v_local_start::time>=h.start_time and v_local_end::time<=h.end_time
 ) then raise exception 'stylist_off_shift'; end if;
 if exists(
   select 1 from public.appointments a where a.salon_id=p_salon and a.branch_id=p_branch
     and a.staff_id=p_staff and a.status in ('pending','confirmed','arrived','waiting','in_service')
     and tstzrange(a.starts_at,a.ends_at)&&tstzrange(p_start,p_start+make_interval(mins=>v_service.duration_min))
 ) then raise exception 'slot_unavailable'; end if;
 v_hold:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
 begin
   insert into public.appointments(
     customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,
     salon_id,branch_id,payment_hold_expires_at,service_duration_min_snapshot
   ) values(
     p_customer,p_staff,p_service,p_start,p_start+make_interval(mins=>v_service.duration_min),v_service.price,
     left('Walk-in · '||coalesce(p_notes,''),500),p_key,p_salon,p_branch,
     now()+make_interval(mins=>v_hold),v_service.duration_min
   ) on conflict(customer_id,idempotency_key) where idempotency_key is not null
     do nothing returning id into v_id;
 exception when exclusion_violation then raise exception 'slot_unavailable';
 end;
 if v_id is null then
   select id into v_id from public.appointments where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
 end if;
 if v_id is null then raise exception 'slot_unavailable'; end if;
 insert into public.notifications(user_id,salon_id,title,body)
 values(p_customer,p_salon,'Walk-in booking created',
   v_service.name||' at '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
   ||'. Pay the configured deposit within '||v_hold::text||' minutes to secure the appointment.'),
   (p_staff,p_salon,'Walk-in appointment added','A walk-in booking was added to your schedule.');
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'appointment.walk_in_created','appointment',v_id::text,
   jsonb_build_object('branch_id',p_branch,'customer_id',p_customer,'staff_id',p_staff,'service_id',p_service,
    'payment_hold_expires_at',now()+make_interval(mins=>v_hold)));
 return v_id;
end;
$fn$;
revoke all on function public.book_walk_in_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.book_walk_in_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) to service_role;


-- Normalize previously waived deposits so the remaining balance can be settled.
update public.appointments
set payment_status='deposit_paid',
    status=case when status='pending' then 'confirmed' else status end,
    payment_hold_expires_at=null,
    updated_at=now()
where deposit_waived_at is not null and payment_status='unpaid'
  and status in ('pending','confirmed','arrived','waiting','in_service','completed');

-- A waived deposit satisfies the deposit milestone; the remaining balance can then
-- be collected through either the non-cash balance route or the branch cash drawer.
create or replace function public.manager_waive_appointment_deposit_for_salon(
 p_actor uuid,p_salon uuid,p_appointment uuid,p_reason text,p_policy text
) returns void language plpgsql security definer set search_path=public as $fn$
declare a public.appointments%rowtype; v_role text;
begin
 select role into v_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
 select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if v_role='manager' and not exists(select 1 from public.salon_branch_assignments
   where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'forbidden'; end if;
 if a.status not in ('pending','confirmed') then raise exception 'invalid_status'; end if;
 if a.payment_status in ('deposit_paid','paid') then raise exception 'deposit_already_paid'; end if;
 if length(trim(coalesce(p_reason,'')))<8 then raise exception 'reason_required'; end if;
 if public.setting_int_for_salon(p_salon,'deposit_waiver_enabled',1)<>1 then raise exception 'waiver_policy_disabled'; end if;
 if coalesce(p_policy,'manager_discretion') not in ('manager_discretion','loyalty_reward','service_recovery') then raise exception 'invalid_waiver_policy'; end if;
 if p_policy='loyalty_reward' and (select count(*) from public.appointments x where x.salon_id=p_salon and x.customer_id=a.customer_id and x.status='completed') < public.setting_int_for_salon(p_salon,'deposit_waiver_loyalty_min_visits',5) then raise exception 'waiver_policy_not_met'; end if;
 if p_policy='service_recovery' and not exists(select 1 from public.appointment_reviews r where r.salon_id=p_salon and r.customer_id=a.customer_id and r.status='published' and r.rating<=2 and r.created_at>=now()-interval '90 days') then raise exception 'waiver_policy_not_met'; end if;
 update public.appointments set deposit_waived_at=now(),deposit_waived_by=p_actor,
   deposit_waiver_reason=trim(p_reason),deposit_waiver_policy=nullif(trim(p_policy),''),
   payment_status='deposit_paid',status=case when status='pending' then 'confirmed' else status end,
   payment_hold_expires_at=null,updated_at=now()
 where id=p_appointment and salon_id=p_salon;
 insert into public.appointment_workflow_events(salon_id,appointment_id,actor_id,event_type,from_status,to_status,reason,metadata)
 values(p_salon,p_appointment,p_actor,'deposit_waived',a.status,
   case when a.status='pending' then 'confirmed' else a.status end,trim(p_reason),
   jsonb_build_object('policy',p_policy,'priority_disclosure_required',true));
 insert into public.notifications(user_id,salon_id,title,body)
 values(a.customer_id,p_salon,'Deposit waived',
   'The salon has waived the deposit for your appointment. The remaining service balance is still payable.');
 insert into public.notifications(user_id,salon_id,title,body)
 select m.user_id,p_salon,'Deposit waiver recorded','A manager/admin waived the deposit for an appointment. Review the appointment history for the reason.'
 from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('owner','admin') and m.user_id<>p_actor;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'appointment.deposit_waived','appointment',p_appointment::text,
   jsonb_build_object('reason',trim(p_reason),'policy',p_policy,'branch_id',a.branch_id));
end;
$fn$;
revoke all on function public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text) to service_role;


create or replace function public.get_slots_for_salon(
 p_salon uuid,p_branch uuid,p_service uuid,p_staff uuid,p_date date
) returns table(slot timestamptz)
language sql stable security definer set search_path=public as $fn$
  with svc as (
    select duration_min from public.salon_services
    where id=p_service and salon_id=p_salon and active and deleted_at is null
      and (branch_id is null or branch_id=p_branch)
  ), hrs as (
    select (p_date+h.start_time) at time zone 'Africa/Nairobi' as s,
           (p_date+h.end_time) at time zone 'Africa/Nairobi' as e
    from public.staff_hours h
    join public.staff_profiles sp on sp.user_id=h.staff_id and sp.salon_id=h.salon_id and sp.active
    join public.staff_services ss on ss.salon_id=h.salon_id and ss.staff_id=h.staff_id and ss.service_id=p_service
    where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
      and h.weekday=extract(dow from p_date)::integer and sp.branch_id=p_branch
  ), grid as (
    select g as slot,g+make_interval(mins=>(select duration_min from svc)) as slot_end,hrs.e
    from hrs,generate_series(hrs.s,hrs.e,interval '30 minutes') g
    where exists(select 1 from svc)
  )
  select grid.slot from grid
  where grid.slot_end<=grid.e
    and grid.slot>now()+make_interval(mins=>public.setting_int_for_salon(p_salon,'lead_minutes',60))
    and not exists (
      select 1 from public.appointments a
      where a.salon_id=p_salon and a.branch_id=p_branch and a.staff_id=p_staff
        and a.status in ('pending','confirmed','arrived','waiting','in_service')
        and tstzrange(a.starts_at,a.ends_at,'[)')&&tstzrange(grid.slot,grid.slot_end,'[)')
    )
  order by grid.slot;
$fn$;
revoke all on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) from public,anon,authenticated;
grant execute on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) to service_role;

create sequence if not exists public.cash_receipt_seq;
revoke all on sequence public.cash_receipt_seq from public,anon,authenticated;
grant usage,select on sequence public.cash_receipt_seq to service_role;

revoke all on function public.cash_actor_can_access_branch(uuid,uuid,uuid,text[]) from public,anon,authenticated;
revoke all on function public.open_cash_drawer_for_salon(uuid,uuid,uuid,integer) from public,anon,authenticated;
revoke all on function public.record_cash_payment_for_salon(uuid,uuid,uuid,uuid,integer,text,boolean) from public,anon,authenticated;
revoke all on function public.add_cash_expense_for_salon(uuid,uuid,uuid,integer,text,text,text) from public,anon,authenticated;
revoke all on function public.close_cash_drawer_for_salon(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
revoke all on function public.request_cash_refund_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.complete_cash_refund_for_salon(uuid,uuid,uuid,text,uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.approve_cash_refund_for_salon(uuid,uuid,uuid,uuid,boolean,text,boolean) from public,anon,authenticated;
revoke all on function public.reconcile_branch_cash_day_for_salon(uuid,uuid,uuid,date,integer,text) from public,anon,authenticated;
grant execute on function public.cash_actor_can_access_branch(uuid,uuid,uuid,text[]) to service_role;
grant execute on function public.open_cash_drawer_for_salon(uuid,uuid,uuid,integer) to service_role;
grant execute on function public.record_cash_payment_for_salon(uuid,uuid,uuid,uuid,integer,text,boolean) to service_role;
grant execute on function public.add_cash_expense_for_salon(uuid,uuid,uuid,integer,text,text,text) to service_role;
grant execute on function public.close_cash_drawer_for_salon(uuid,uuid,uuid,integer,text) to service_role;
grant execute on function public.request_cash_refund_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.complete_cash_refund_for_salon(uuid,uuid,uuid,text,uuid,text,boolean) to service_role;
grant execute on function public.approve_cash_refund_for_salon(uuid,uuid,uuid,uuid,boolean,text,boolean) to service_role;
grant execute on function public.reconcile_branch_cash_day_for_salon(uuid,uuid,uuid,date,integer,text) to service_role;

commit;
