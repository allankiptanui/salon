-- 0011: tenant-scoped member administration and broadcasts.
begin;

alter table public.salon_customers add column if not exists active boolean not null default true;

create or replace function public.set_salon_member_role(
  p_actor uuid,p_salon uuid,p_user uuid,p_role text
) returns void
language plpgsql security definer set search_path=public as $fn$
declare v_old text; v_branch uuid; v_other_memberships integer;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
  if p_actor=p_user then raise exception 'cannot_change_self'; end if;
  if p_role not in ('customer','staff','manager','admin') then raise exception 'invalid_role'; end if;
  if not exists(select 1 from public.profiles where id=p_user and deleted_at is null) then raise exception 'not_found'; end if;
  select role into v_old from public.salon_memberships where salon_id=p_salon and user_id=p_user for update;
  if v_old in ('owner','admin') and p_role not in ('admin') and
    (select count(*) from public.salon_memberships where salon_id=p_salon and role in ('owner','admin') and active and user_id<>p_user)<1
    then raise exception 'last_admin'; end if;
  if v_old='staff' and p_role<>'staff' and exists(
    select 1 from public.appointments where salon_id=p_salon and staff_id=p_user
      and status in ('pending','confirmed') and starts_at>now()
  ) then raise exception 'has_future_appointments'; end if;
  if p_role='customer' then
    delete from public.salon_memberships where salon_id=p_salon and user_id=p_user;
    insert into public.salon_customers(salon_id,customer_id) values(p_salon,p_user)
    on conflict(salon_id,customer_id) do update set active=true;
    update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
  else
    delete from public.salon_customers where salon_id=p_salon and customer_id=p_user;
    insert into public.salon_memberships(salon_id,user_id,role,active)
    values(p_salon,p_user,case when p_role='admin' then 'owner' else p_role end,true)
    on conflict(salon_id,user_id) do update set role=excluded.role,active=true;
    if p_role='staff' then
      select id into v_branch from public.salon_branches where salon_id=p_salon and is_primary and active;
      if exists(select 1 from public.staff_profiles where user_id=p_user and salon_id<>p_salon) then
        raise exception 'staff_identity_already_assigned';
      end if;
      insert into public.staff_profiles(user_id,salon_id,branch_id,active)
      values(p_user,p_salon,v_branch,true)
      on conflict(user_id) do update set salon_id=excluded.salon_id,branch_id=excluded.branch_id,active=true;
    elsif v_old='staff' then
      update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
    end if;
  end if;
  select count(*) into v_other_memberships from public.salon_memberships
    where user_id=p_user and active and salon_id<>p_salon;
  if v_other_memberships=0 then
    update public.profiles set role=p_role where id=p_user;
  end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'membership.role','membership',p_user::text,jsonb_build_object('from',v_old,'to',p_role));
end;
$fn$;

create or replace function public.set_salon_member_active(
  p_actor uuid,p_salon uuid,p_user uuid,p_active boolean
) returns void
language plpgsql security definer set search_path=public as $fn$
declare v_role text;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
  if p_actor=p_user then raise exception 'cannot_change_self'; end if;
  select role into v_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_user for update;
  if not found then
    update public.salon_customers set active=p_active where salon_id=p_salon and customer_id=p_user;
    if not found then raise exception 'not_found'; end if;
    if not p_active then
      update public.appointments set status='cancelled',updated_at=now()
      where salon_id=p_salon and customer_id=p_user and status in ('pending','confirmed') and starts_at>now();
    end if;
    insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
    values(p_actor,p_salon,case when p_active then 'customer.restore' else 'customer.suspend' end,'customer',p_user::text);
    return;
  end if;
  if not p_active and v_role='staff' and exists(
    select 1 from public.appointments where salon_id=p_salon and staff_id=p_user
      and status in ('pending','confirmed') and starts_at>now()
  ) then raise exception 'has_future_appointments'; end if;
  if not p_active and v_role in ('owner','admin') and
    (select count(*) from public.salon_memberships where salon_id=p_salon and role in ('owner','admin') and active and user_id<>p_user)<1
    then raise exception 'last_admin'; end if;
  update public.salon_memberships set active=p_active where salon_id=p_salon and user_id=p_user;
  if not p_active then
    update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
    update public.appointments set status='cancelled',updated_at=now()
    where salon_id=p_salon and customer_id=p_user and status in ('pending','confirmed') and starts_at>now();
  end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
  values(p_actor,p_salon,case when p_active then 'membership.restore' else 'membership.suspend' end,'membership',p_user::text);
end;
$fn$;

create or replace function public.broadcast_notification_for_salon(
  p_actor uuid,p_salon uuid,p_audience text,p_title text,p_body text
) returns integer language plpgsql security definer set search_path=public as $fn$
declare n integer;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
  if p_audience not in ('customers','staff','managers','all') then raise exception 'invalid_audience'; end if;
  if length(trim(coalesce(p_title,'')))=0 or length(p_title)>80 or length(coalesce(p_body,''))>500 then raise exception 'invalid_message'; end if;
  insert into public.notifications(user_id,salon_id,title,body)
  select x.user_id,p_salon,trim(p_title),nullif(trim(coalesce(p_body,'')),'')
  from (
    select customer_id user_id from public.salon_customers where salon_id=p_salon and active and p_audience in ('customers','all')
    union
    select user_id from public.salon_memberships
      where salon_id=p_salon and active
        and (p_audience='all' or (p_audience='staff' and role='staff')
          or (p_audience='managers' and role in ('manager','owner','admin')))
  ) x;
  get diagnostics n=row_count;
  insert into public.audit_logs(actor_id,salon_id,action,entity,meta)
  values(p_actor,p_salon,'broadcast.send','notification',jsonb_build_object('audience',p_audience,'recipients',n));
  return n;
end;
$fn$;

revoke all on function public.set_salon_member_role(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.set_salon_member_active(uuid,uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.broadcast_notification_for_salon(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.set_salon_member_role(uuid,uuid,uuid,text) to service_role;
grant execute on function public.set_salon_member_active(uuid,uuid,uuid,boolean) to service_role;
grant execute on function public.broadcast_notification_for_salon(uuid,uuid,text,text,text) to service_role;

commit;
