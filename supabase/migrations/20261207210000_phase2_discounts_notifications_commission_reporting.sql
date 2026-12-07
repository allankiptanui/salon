-- Phase 2: discount authorization, notification delivery controls, and per-service commission accounting.
-- This migration is additive. Existing payments, appointments, and ledger rows are preserved.
begin;

-- ---------------------------------------------------------------------------
-- Discount rules and immutable application snapshots
-- ---------------------------------------------------------------------------
create table if not exists public.discount_rules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid,
  service_id uuid,
  name text not null check (length(trim(name)) between 3 and 100),
  description text,
  discount_type text not null check (discount_type in ('percentage','fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  max_discount_amount integer check (max_discount_amount is null or max_discount_amount > 0),
  starts_at timestamptz not null,
  ends_at timestamptz,
  active boolean not null default true,
  allow_stacking boolean not null default false check (allow_stacking = false),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint discount_rule_dates_check check (ends_at is null or ends_at > starts_at),
  constraint discount_rule_percentage_check check (discount_type <> 'percentage' or discount_value <= 100),
  constraint discount_rule_branch_fk foreign key (salon_id,branch_id) references public.salon_branches(salon_id,id),
  constraint discount_rule_service_fk foreign key (salon_id,service_id) references public.salon_services(salon_id,id)
);
create index if not exists discount_rules_scope_idx
  on public.discount_rules(salon_id,branch_id,service_id,active,starts_at,ends_at);

alter table public.appointments
  add column if not exists gross_price integer,
  add column if not exists discount_amount integer not null default 0,
  add column if not exists discount_rule_id uuid references public.discount_rules(id),
  add column if not exists discounted_at timestamptz,
  add column if not exists discounted_by uuid references public.profiles(id);

alter table public.appointments
  drop constraint if exists appointments_discount_amount_check;
alter table public.appointments
  add constraint appointments_discount_amount_check
  check (discount_amount >= 0 and (gross_price is null or gross_price >= price)
    and (gross_price is null or gross_price - discount_amount = price));

create table if not exists public.appointment_discounts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  branch_id uuid not null,
  appointment_id uuid not null references public.appointments(id) on delete restrict,
  rule_id uuid not null references public.discount_rules(id) on delete restrict,
  actor_id uuid not null references public.profiles(id),
  reason text not null check (length(trim(reason)) between 5 and 500),
  gross_price integer not null check (gross_price >= 0),
  discount_amount integer not null check (discount_amount > 0),
  net_price integer not null check (net_price >= 0),
  rule_snapshot jsonb not null,
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  created_at timestamptz not null default now(),
  constraint appointment_discounts_amount_check check (gross_price-discount_amount=net_price),
  constraint appointment_discounts_branch_fk foreign key (salon_id,branch_id) references public.salon_branches(salon_id,id),
  constraint appointment_discounts_appointment_uq unique (appointment_id),
  constraint appointment_discounts_idempotency_uq unique (salon_id,idempotency_key)
);
create index if not exists appointment_discounts_branch_date_idx
  on public.appointment_discounts(salon_id,branch_id,created_at desc);

create or replace function public.apply_appointment_discount_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_rule uuid,p_reason text,p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=public
as $$
declare
  a public.appointments%rowtype;
  r public.discount_rules%rowtype;
  v_role text;
  v_amount integer;
  v_gross integer;
  v_net integer;
  v_existing public.appointment_discounts%rowtype;
  v_id uuid;
begin
  if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'invalid_discount_reason'; end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then raise exception 'invalid_idempotency_key'; end if;

  select m.role into v_role from public.salon_memberships m
  join public.profiles p on p.id=m.user_id
  where m.salon_id=p_salon and m.user_id=p_actor and m.active
    and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role not in ('manager','admin','owner') then raise exception 'forbidden'; end if;

  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' and not exists (
    select 1 from public.salon_branch_assignments ba
    where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=a.branch_id and ba.active
  ) then raise exception 'forbidden'; end if;

  select * into v_existing from public.appointment_discounts
    where salon_id=p_salon and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.appointment_id<>p_appointment or v_existing.rule_id<>p_rule then raise exception 'idempotency_key_conflict'; end if;
    return v_existing.id;
  end if;
  if exists(select 1 from public.appointment_discounts where appointment_id=p_appointment) then raise exception 'discount_already_applied'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_discountable'; end if;
  if exists(select 1 from public.salon_payments where appointment_id=a.id and salon_id=p_salon and status='succeeded') then
    raise exception 'payment_already_received';
  end if;

  select * into r from public.discount_rules
  where id=p_rule and salon_id=p_salon and active
    and starts_at<=now() and (ends_at is null or ends_at>now())
    and (branch_id is null or branch_id=a.branch_id)
    and (service_id is null or service_id=a.service_id);
  if not found then raise exception 'discount_rule_unavailable'; end if;
  v_gross:=coalesce(a.gross_price,a.price);
  v_amount:=case when r.discount_type='percentage'
    then round(v_gross*r.discount_value/100.0)::integer
    else least(v_gross,round(r.discount_value)::integer) end;
  if r.max_discount_amount is not null then v_amount:=least(v_amount,r.max_discount_amount); end if;
  if v_amount<1 or v_amount>=v_gross then raise exception 'discount_amount_invalid'; end if;
  v_net:=v_gross-v_amount;

  insert into public.appointment_discounts(
    salon_id,branch_id,appointment_id,rule_id,actor_id,reason,gross_price,discount_amount,net_price,rule_snapshot,idempotency_key
  ) values (
    p_salon,a.branch_id,a.id,r.id,p_actor,trim(p_reason),v_gross,v_amount,v_net,
    jsonb_build_object('name',r.name,'discount_type',r.discount_type,'discount_value',r.discount_value,
      'max_discount_amount',r.max_discount_amount,'branch_id',r.branch_id,'service_id',r.service_id),
    p_idempotency_key
  ) returning id into v_id;

  update public.appointments set gross_price=v_gross,discount_amount=v_amount,discount_rule_id=r.id,
    discounted_at=now(),discounted_by=p_actor,price=v_net,updated_at=now()
  where id=a.id and salon_id=p_salon;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'discount.applied','appointment_discount',v_id::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'rule_id',r.id,
      'gross_price',v_gross,'discount_amount',v_amount,'net_price',v_net,'reason',trim(p_reason)));
  return v_id;
end $$;

revoke all on function public.apply_appointment_discount_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.apply_appointment_discount_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;

-- ---------------------------------------------------------------------------
-- Notification channel preferences and idempotent delivery job metadata
-- ---------------------------------------------------------------------------
create table if not exists public.notification_channel_preferences (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('email','sms','whatsapp')),
  transactional_opt_in boolean not null default false,
  marketing_opt_in boolean not null default false,
  verified_at timestamptz,
  opted_out_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(salon_id,user_id,channel)
);
alter table public.notifications
  add column if not exists event_class text not null default 'transactional'
    check (event_class in ('transactional','marketing'));
alter table public.notification_delivery_jobs
  drop constraint if exists notification_delivery_jobs_status_check;
alter table public.notification_delivery_jobs
  add constraint notification_delivery_jobs_status_check
  check (status in ('queued','processing','sent','delivered','failed','suppressed'));
alter table public.notification_delivery_jobs
  drop constraint if exists notification_delivery_jobs_channel_check;
alter table public.notification_delivery_jobs
  add constraint notification_delivery_jobs_channel_check
  check (channel in ('email','sms','whatsapp'));
alter table public.notification_delivery_jobs
  add column if not exists event_class text not null default 'transactional'
    check (event_class in ('transactional','marketing')),
  add column if not exists idempotency_key text,
  add column if not exists max_attempts integer not null default 5 check (max_attempts between 1 and 10),
  add column if not exists locked_at timestamptz,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists delivered_at timestamptz;
create unique index if not exists notification_delivery_idempotency_uq
  on public.notification_delivery_jobs(notification_id,channel) where notification_id is not null;
create index if not exists notification_delivery_queue_idx
  on public.notification_delivery_jobs(status,next_attempt_at,created_at)
  where status in ('queued','failed');

create or replace function public.enqueue_notification_delivery_jobs()
returns trigger language plpgsql security definer set search_path=public
as $$
declare v_event_class text;
begin
  v_event_class:=new.event_class;
  insert into public.notification_delivery_jobs(
    salon_id,notification_id,user_id,channel,status,attempts,next_attempt_at,event_class,idempotency_key
  )
  select new.salon_id,new.id,new.user_id,p.channel,'queued',0,now(),v_event_class,new.id::text||':'||p.channel
  from public.notification_channel_preferences p
  where p.salon_id=new.salon_id and p.user_id=new.user_id
    and p.opted_out_at is null
    and case when v_event_class='marketing' then p.marketing_opt_in else p.transactional_opt_in end
  on conflict (notification_id,channel) where notification_id is not null do nothing;
  return new;
end $$;
drop trigger if exists notifications_enqueue_external_delivery on public.notifications;
create trigger notifications_enqueue_external_delivery
after insert on public.notifications
for each row execute function public.enqueue_notification_delivery_jobs();

-- ---------------------------------------------------------------------------
-- Commission service attribution, immutable rule snapshots and adjustments
-- ---------------------------------------------------------------------------
alter table public.staff_commission_ledger
  add column if not exists service_id uuid references public.salon_services(id),
  add column if not exists attribution_id uuid,
  add column if not exists gross_basis_amount integer not null default 0,
  add column if not exists discount_amount integer not null default 0,
  add column if not exists rule_snapshot jsonb not null default '{}'::jsonb;
alter table public.staff_commission_ledger
  drop constraint if exists staff_commission_ledger_basis_amount_check;
alter table public.staff_commission_ledger
  add constraint staff_commission_ledger_basis_amount_check check (basis_amount>=0);
alter table public.staff_commission_ledger
  drop constraint if exists staff_commission_ledger_discount_check;
alter table public.staff_commission_ledger
  add constraint staff_commission_ledger_discount_check
  check (gross_basis_amount>=discount_amount and discount_amount>=0
    and gross_basis_amount-discount_amount=basis_amount);
alter table public.staff_commission_ledger
  drop constraint if exists staff_commission_ledger_salon_id_appointment_id_staff_id_key;
create unique index if not exists staff_commission_default_attribution_uq
  on public.staff_commission_ledger(salon_id,appointment_id,staff_id) where attribution_id is null;
create unique index if not exists staff_commission_attribution_uq
  on public.staff_commission_ledger(attribution_id) where attribution_id is not null;

create table if not exists public.appointment_service_attributions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  branch_id uuid not null,
  appointment_id uuid not null references public.appointments(id) on delete restrict,
  service_id uuid not null references public.salon_services(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  gross_amount integer not null check (gross_amount>=0),
  recorded_by uuid not null references public.profiles(id),
  reason text not null check (length(trim(reason)) between 5 and 500),
  created_at timestamptz not null default now(),
  constraint appointment_service_attribution_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id),
  constraint appointment_service_attribution_uq unique(appointment_id,service_id,staff_id)
);
alter table public.staff_commission_ledger
  add constraint staff_commission_ledger_attribution_fk
  foreign key (attribution_id) references public.appointment_service_attributions(id) on delete restrict;

create or replace function public.record_appointment_service_attribution_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_service uuid,p_staff uuid,p_gross_amount integer,p_reason text
) returns uuid language plpgsql security definer set search_path=public
as $
declare a public.appointments%rowtype; v_role text; v_id uuid; v_total integer; v_service_branch uuid;
begin
  if p_gross_amount is null or p_gross_amount<0 or length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then
    raise exception 'invalid_commission_attribution';
  end if;
  select m.role into v_role from public.salon_memberships m
    join public.profiles p on p.id=m.user_id
    where m.salon_id=p_salon and m.user_id=p_actor and m.active
      and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if a.status in ('completed','cancelled','no_show') then raise exception 'appointment_locked'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments ba
    where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=a.branch_id and ba.active) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_services s where s.id=p_service and s.salon_id=p_salon and s.active and s.deleted_at is null
    and (s.branch_id is null or s.branch_id=a.branch_id)) then raise exception 'service_unavailable'; end if;
  if not exists(select 1 from public.staff_profiles sp join public.staff_services ss
    on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id
    where sp.salon_id=p_salon and sp.user_id=p_staff and sp.active and sp.branch_id=a.branch_id
      and ss.service_id=p_service and ss.active) then raise exception 'staff_service_unavailable'; end if;
  select coalesce(sum(x.gross_amount),0)::integer into v_total
    from public.appointment_service_attributions x
    where x.appointment_id=a.id and not (x.service_id=p_service and x.staff_id=p_staff);
  if v_total+p_gross_amount>coalesce(a.gross_price,a.price) then raise exception 'commission_attribution_overflow'; end if;
  insert into public.appointment_service_attributions(salon_id,branch_id,appointment_id,service_id,staff_id,gross_amount,recorded_by,reason)
  values(p_salon,a.branch_id,a.id,p_service,p_staff,p_gross_amount,p_actor,trim(p_reason))
  on conflict(appointment_id,service_id,staff_id) do update
    set gross_amount=excluded.gross_amount,recorded_by=excluded.recorded_by,reason=excluded.reason
  returning id into v_id;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'commission.attribution.recorded','appointment_service_attribution',v_id::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'service_id',p_service,'staff_id',p_staff,'gross_amount',p_gross_amount,'reason',trim(p_reason)));
  return v_id;
end $;
revoke all on function public.record_appointment_service_attribution_for_salon(uuid,uuid,uuid,uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.record_appointment_service_attribution_for_salon(uuid,uuid,uuid,uuid,uuid,integer,text) to service_role;

create table if not exists public.staff_commission_adjustments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  branch_id uuid not null,
  commission_ledger_id uuid not null references public.staff_commission_ledger(id) on delete restrict,
  staff_id uuid not null references public.staff_profiles(user_id),
  adjustment_amount integer not null check (adjustment_amount<>0),
  adjustment_type text not null check (adjustment_type in ('adjustment','reversal')),
  reason text not null check (length(trim(reason)) between 5 and 500),
  status text not null default 'pending' check (status in ('pending','approved','paid','rejected')),
  created_by uuid not null references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  idempotency_key text not null check(length(idempotency_key) between 8 and 100),
  constraint commission_adjustment_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id)
);
create unique index if not exists commission_adjustments_idempotency_uq on public.staff_commission_adjustments(salon_id,idempotency_key);
create unique index if not exists commission_adjustments_single_reversal_uq on public.staff_commission_adjustments(commission_ledger_id) where adjustment_type='reversal' and status<>'rejected';
create index if not exists commission_adjustments_scope_idx
  on public.staff_commission_adjustments(salon_id,branch_id,status,created_at desc);

create or replace function public.claim_notification_delivery_jobs(p_limit integer default 25)
returns table(job_id uuid,notification_id uuid,user_id uuid,channel text,event_class text,title text,body text,email text,phone text)
language plpgsql security definer set search_path=public
as $
begin
  return query
  with candidates as (
    select j.id
    from public.notification_delivery_jobs j
    join public.notifications n on n.id=j.notification_id
    join public.notification_channel_preferences p
      on p.salon_id=j.salon_id and p.user_id=j.user_id and p.channel=j.channel
    where j.status in ('queued','failed')
      and j.attempts<j.max_attempts
      and j.next_attempt_at<=now()
      and (j.locked_at is null or j.locked_at<now()-interval '10 minutes')
      and p.opted_out_at is null
      and case when j.event_class='marketing' then p.marketing_opt_in else p.transactional_opt_in end
    order by j.next_attempt_at,j.created_at
    for update of j skip locked
    limit greatest(1,least(coalesce(p_limit,25),100))
  ), claimed as (
    update public.notification_delivery_jobs j
      set status='processing',attempts=j.attempts+1,locked_at=now(),updated_at=now()
    from candidates c where j.id=c.id
    returning j.*
  )
  select c.id,c.notification_id,c.user_id,c.channel,c.event_class,n.title,n.body,p.email,p.phone
  from claimed c
  join public.notifications n on n.id=c.notification_id
  join public.profiles p on p.id=c.user_id;
end $;
revoke all on function public.claim_notification_delivery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_notification_delivery_jobs(integer) to service_role;

create or replace function public.record_staff_commission_adjustment_for_salon(
  p_actor uuid,p_salon uuid,p_ledger uuid,p_amount integer,p_type text,p_reason text,p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=public
as $
declare e public.staff_commission_ledger%rowtype; v_role text; v_existing uuid; v_reversed integer;
begin
  if p_amount=0 or length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500
    or length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then raise exception 'invalid_commission_adjustment'; end if;
  if p_type not in ('adjustment','reversal') or (p_type='reversal' and p_amount>=0) then raise exception 'invalid_commission_adjustment'; end if;
  select m.role into v_role from public.salon_memberships m join public.profiles p on p.id=m.user_id
   where m.salon_id=p_salon and m.user_id=p_actor and m.active and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  select * into e from public.staff_commission_ledger where id=p_ledger and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments ba
    where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=e.branch_id and ba.active) then raise exception 'forbidden'; end if;
  select id into v_existing from public.staff_commission_adjustments where salon_id=p_salon and idempotency_key=p_idempotency_key;
  if found then return v_existing; end if;
  if p_type='reversal' then
    select coalesce(sum(abs(adjustment_amount)),0)::integer into v_reversed from public.staff_commission_adjustments
      where commission_ledger_id=e.id and adjustment_type='reversal' and status<>'rejected';
    if abs(p_amount)+v_reversed>e.commission_amount then raise exception 'commission_reversal_exceeds_accrual'; end if;
  end if;
  insert into public.staff_commission_adjustments(salon_id,branch_id,commission_ledger_id,staff_id,adjustment_amount,adjustment_type,reason,status,created_by,idempotency_key)
  values(p_salon,e.branch_id,e.id,e.staff_id,p_amount,p_type,trim(p_reason),'pending',p_actor,p_idempotency_key)
  returning id into v_existing;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'commission.adjustment.requested','staff_commission_adjustment',v_existing::text,
    jsonb_build_object('ledger_id',e.id,'branch_id',e.branch_id,'staff_id',e.staff_id,'amount',p_amount,'type',p_type,'reason',trim(p_reason)));
  return v_existing;
end $;
revoke all on function public.record_staff_commission_adjustment_for_salon(uuid,uuid,uuid,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.record_staff_commission_adjustment_for_salon(uuid,uuid,uuid,integer,text,text,text) to service_role;

create or replace function public.accrue_staff_commission_on_completion()
returns trigger language plpgsql security definer set search_path=public
as $$
declare
  r public.staff_commission_rules%rowtype;
  v_gross integer;
  v_discount integer;
  v_basis integer;
  v_amount integer;
  v_attribution record;
  v_has_attributions boolean;
begin
  if new.status<>'completed' or old.status='completed' then return new; end if;

  select exists(select 1 from public.appointment_service_attributions x where x.appointment_id=new.id)
    into v_has_attributions;
  if v_has_attributions then
    if (select coalesce(sum(x.gross_amount),0) from public.appointment_service_attributions x where x.appointment_id=new.id) <> coalesce(new.gross_price,new.price) then
      raise exception 'commission_attribution_total_mismatch';
    end if;
    for v_attribution in
      select x.* from public.appointment_service_attributions x where x.appointment_id=new.id
    loop
      v_gross:=v_attribution.gross_amount;
      v_discount:=case when coalesce(new.gross_price,0)>0
        then round(new.discount_amount::numeric*v_gross/new.gross_price)::integer else 0 end;
      v_discount:=least(v_discount,v_gross);
      v_basis:=v_gross-v_discount;
      select * into r from public.staff_commission_rules
      where salon_id=new.salon_id and active
        and (branch_id is null or branch_id=new.branch_id)
        and (service_id is null or service_id=v_attribution.service_id)
        and effective_from<=current_date and (effective_to is null or effective_to>=current_date)
      order by
        case when branch_id is not null and service_id is not null then 4
             when service_id is not null then 3
             when branch_id is not null then 2 else 1 end desc,
        effective_from desc,created_at desc limit 1;
      if found then
        v_amount:=case when r.calculation='fixed' then round(r.rate)::integer else round(v_basis*r.rate/100)::integer end;
        insert into public.staff_commission_ledger(
          salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status,
          service_id,attribution_id,gross_basis_amount,discount_amount,rule_snapshot
        ) values(new.salon_id,new.branch_id,v_attribution.staff_id,new.id,r.id,v_basis,greatest(v_amount,0),r.currency,'accrued',
          v_attribution.service_id,v_attribution.id,v_gross,v_discount,
          jsonb_build_object('label',r.label,'calculation',r.calculation,'rate',r.rate,
            'effective_from',r.effective_from,'effective_to',r.effective_to,'branch_id',r.branch_id,'service_id',r.service_id))
        on conflict do nothing;
      end if;
    end loop;
  else
    v_gross:=coalesce(new.gross_price,new.price);
    v_discount:=coalesce(new.discount_amount,0);
    v_basis:=greatest(0,new.price);
    select * into r from public.staff_commission_rules
    where salon_id=new.salon_id and active
      and (branch_id is null or branch_id=new.branch_id)
      and (service_id is null or service_id=new.service_id)
      and effective_from<=current_date and (effective_to is null or effective_to>=current_date)
    order by
      case when branch_id is not null and service_id is not null then 4
           when service_id is not null then 3
           when branch_id is not null then 2 else 1 end desc,
      effective_from desc,created_at desc limit 1;
    if found and new.staff_id is not null then
      v_amount:=case when r.calculation='fixed' then round(r.rate)::integer else round(v_basis*r.rate/100)::integer end;
      insert into public.staff_commission_ledger(
        salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status,
        service_id,gross_basis_amount,discount_amount,rule_snapshot
      ) values(new.salon_id,new.branch_id,new.staff_id,new.id,r.id,v_basis,greatest(v_amount,0),r.currency,'accrued',
        new.service_id,v_gross,v_discount,
        jsonb_build_object('label',r.label,'calculation',r.calculation,'rate',r.rate,
          'effective_from',r.effective_from,'effective_to',r.effective_to,'branch_id',r.branch_id,'service_id',r.service_id))
      on conflict do nothing;
    end if;
  end if;
  return new;
end $$;

revoke all on public.discount_rules,public.appointment_discounts,public.notification_channel_preferences,
  public.appointment_service_attributions,public.staff_commission_adjustments from public,anon,authenticated;
grant all on public.discount_rules,public.appointment_discounts,public.notification_channel_preferences,
  public.appointment_service_attributions,public.staff_commission_adjustments to service_role;
alter table public.discount_rules enable row level security;
alter table public.appointment_discounts enable row level security;
alter table public.notification_channel_preferences enable row level security;
alter table public.appointment_service_attributions enable row level security;
alter table public.staff_commission_adjustments enable row level security;

commit;
