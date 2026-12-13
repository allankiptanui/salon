-- 0016: enforce the owner/admin hierarchy inside privileged membership RPCs.
-- Salon admins may manage managers, staff and customers, but not owner/admin accounts
-- or admin privileges. Owner remains the final authority.
begin;

create or replace function public.set_salon_member_role(
  p_actor uuid,p_salon uuid,p_user uuid,p_role text
) returns void
language plpgsql security definer set search_path=public as $fn$
declare v_old text; v_actor_role text; v_branch uuid; v_other_memberships integer;
begin
  select role into v_actor_role from public.salon_memberships
  where user_id=p_actor and salon_id=p_salon and active;
  if v_actor_role not in ('owner','admin') then raise exception 'forbidden'; end if;
  if p_actor=p_user then raise exception 'cannot_change_self'; end if;
  if p_role not in ('customer','staff','manager','admin') then raise exception 'invalid_role'; end if;
  if not exists(select 1 from public.profiles where id=p_user and deleted_at is null) then raise exception 'not_found'; end if;
  select role into v_old from public.salon_memberships
  where salon_id=p_salon and user_id=p_user for update;
  if not found and not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_user) then
    raise exception 'not_found';
  end if;
  if v_actor_role='admin' and v_old in ('owner','admin') then raise exception 'authority_required'; end if;
  if v_actor_role='admin' and p_role='admin' then raise exception 'authority_required'; end if;
  if v_old in ('owner','admin') and p_role not in ('admin') and
    (select count(*) from public.salon_memberships
     where salon_id=p_salon and role in ('owner','admin') and active and user_id<>p_user)<1
    then raise exception 'last_admin'; end if;

  if p_role='customer' then
    delete from public.salon_memberships where salon_id=p_salon and user_id=p_user;
    insert into public.salon_customers(salon_id,customer_id,active) values(p_salon,p_user,true)
    on conflict(salon_id,customer_id) do update set active=true;
    update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
  else
    delete from public.salon_customers where salon_id=p_salon and customer_id=p_user;
    insert into public.salon_memberships(salon_id,user_id,role,active)
    values(p_salon,p_user,p_role,true)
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
declare v_role text; v_actor_role text;
begin
  select role into v_actor_role from public.salon_memberships
  where user_id=p_actor and salon_id=p_salon and active;
  if v_actor_role not in ('owner','admin') then raise exception 'forbidden'; end if;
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
  if v_actor_role='admin' and v_role in ('owner','admin') then raise exception 'authority_required'; end if;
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

revoke all on function public.set_salon_member_role(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.set_salon_member_active(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.set_salon_member_role(uuid,uuid,uuid,text) to service_role;
grant execute on function public.set_salon_member_active(uuid,uuid,uuid,boolean) to service_role;
commit;
