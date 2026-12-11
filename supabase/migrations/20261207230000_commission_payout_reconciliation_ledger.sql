-- Add a payout ledger so commission settlement has a method, reference, actor and timestamp.
begin;
create table if not exists public.staff_commission_payouts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  branch_id uuid not null,
  staff_id uuid not null references public.staff_profiles(user_id),
  commission_ledger_id uuid references public.staff_commission_ledger(id) on delete restrict,
  commission_adjustment_id uuid references public.staff_commission_adjustments(id) on delete restrict,
  appointment_id uuid references public.appointments(id) on delete restrict,
  service_id uuid references public.salon_services(id),
  amount integer not null check(amount>0),
  direction text not null check(direction in ('outgoing','recovery')),
  method text not null check(method in ('cash','bank','other')),
  reference text not null check(length(trim(reference)) between 3 and 120),
  paid_by uuid not null references public.profiles(id),
  paid_at timestamptz not null default now(),
  idempotency_key text not null check(length(idempotency_key) between 8 and 100),
  created_at timestamptz not null default now(),
  constraint staff_commission_payout_branch_fk foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id),
  constraint staff_commission_payout_target_check check (
    (commission_ledger_id is not null and commission_adjustment_id is null)
    or (commission_ledger_id is null and commission_adjustment_id is not null)
  )
);
create unique index if not exists staff_commission_payout_idempotency_uq
  on public.staff_commission_payouts(salon_id,idempotency_key);
create unique index if not exists staff_commission_payout_ledger_uq
  on public.staff_commission_payouts(commission_ledger_id) where commission_ledger_id is not null;
create unique index if not exists staff_commission_payout_adjustment_uq
  on public.staff_commission_payouts(commission_adjustment_id) where commission_adjustment_id is not null;
create index if not exists staff_commission_payout_scope_idx
  on public.staff_commission_payouts(salon_id,branch_id,paid_at desc);

alter table public.staff_commission_ledger
  add column if not exists paid_by uuid references public.profiles(id),
  add column if not exists payout_id uuid references public.staff_commission_payouts(id);
alter table public.staff_commission_adjustments
  add column if not exists paid_by uuid references public.profiles(id),
  add column if not exists paid_at timestamptz,
  add column if not exists payout_id uuid references public.staff_commission_payouts(id);

create or replace function public.record_staff_commission_payout_for_salon(
  p_actor uuid,p_salon uuid,p_ledger uuid,p_adjustment uuid,p_method text,p_reference text,p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=public
as $payout$
declare v_role text; e public.staff_commission_ledger%rowtype; a public.staff_commission_adjustments%rowtype;
  v_payout uuid; v_amount integer; v_direction text; v_branch uuid; v_staff uuid; v_appointment uuid; v_service uuid;
begin
  if (p_ledger is null)=(p_adjustment is null) then raise exception 'invalid_payout_target'; end if;
  if p_method not in ('cash','bank','other') or length(trim(coalesce(p_reference,'')))<3
    or length(p_reference)>120 or length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then
    raise exception 'invalid_payout_details';
  end if;
  select m.role into v_role from public.salon_memberships m
    where m.salon_id=p_salon and m.user_id=p_actor and m.active;
  if v_role is null or v_role not in ('admin','owner') then raise exception 'forbidden'; end if;
  if p_ledger is not null then
    select * into e from public.staff_commission_ledger where id=p_ledger and salon_id=p_salon for update;
    if not found then raise exception 'not_found'; end if;
    if e.status<>'approved' then raise exception 'invalid_payout_transition'; end if;
    v_amount:=e.commission_amount;v_direction:='outgoing';v_branch:=e.branch_id;v_staff:=e.staff_id;
    v_appointment:=e.appointment_id;v_service:=e.service_id;
  else
    select * into a from public.staff_commission_adjustments where id=p_adjustment and salon_id=p_salon for update;
    if not found then raise exception 'not_found'; end if;
    if a.status<>'approved' then raise exception 'invalid_payout_transition'; end if;
    select appointment_id,service_id into v_appointment,v_service
      from public.staff_commission_ledger where id=a.commission_ledger_id;
    v_amount:=abs(a.adjustment_amount);v_direction:=case when a.adjustment_amount<0 then 'recovery' else 'outgoing' end;
    v_branch:=a.branch_id;v_staff:=a.staff_id;
  end if;
  select id into v_payout from public.staff_commission_payouts
    where salon_id=p_salon and idempotency_key=p_idempotency_key;
  if found then return v_payout; end if;
  insert into public.staff_commission_payouts(
    salon_id,branch_id,staff_id,commission_ledger_id,commission_adjustment_id,appointment_id,service_id,
    amount,direction,method,reference,paid_by,idempotency_key
  ) values(p_salon,v_branch,v_staff,p_ledger,p_adjustment,v_appointment,v_service,
    v_amount,v_direction,p_method,trim(p_reference),p_actor,p_idempotency_key)
  returning id into v_payout;
  if p_ledger is not null then
    update public.staff_commission_ledger set status='paid',paid_at=now(),paid_by=p_actor,payout_id=v_payout where id=p_ledger;
  else
    update public.staff_commission_adjustments set status='paid',paid_at=now(),paid_by=p_actor,payout_id=v_payout where id=p_adjustment;
  end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'commission.payout.recorded','staff_commission_payout',v_payout::text,
    jsonb_build_object('branch_id',v_branch,'staff_id',v_staff,'amount',v_amount,'direction',v_direction,
      'method',p_method,'reference',trim(p_reference),'commission_ledger_id',p_ledger,'commission_adjustment_id',p_adjustment));
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_staff,p_salon,'Commission payout recorded',
    case when v_direction='recovery' then 'A commission recovery of KES '||v_amount||' was recorded.'
      else 'A commission payout of KES '||v_amount||' was recorded.' end);
  return v_payout;
end $payout$;
revoke all on function public.record_staff_commission_payout_for_salon(uuid,uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.record_staff_commission_payout_for_salon(uuid,uuid,uuid,uuid,text,text,text) to service_role;

revoke all on public.staff_commission_payouts from public,anon,authenticated;
grant all on public.staff_commission_payouts to service_role;
alter table public.staff_commission_payouts enable row level security;
commit;
