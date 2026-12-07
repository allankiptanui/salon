-- Keep the legacy profile role in sync when no other salon membership exists.
create or replace function public.provision_receptionist_access(
  p_actor uuid, p_salon uuid, p_user uuid, p_branch_ids uuid[], p_active boolean default true
) returns void
language plpgsql security definer set search_path = public
as $fn$
declare v_actor_role text; v_old_role text; v_requested integer; v_valid integer; v_other_memberships integer;
begin
  select role into v_actor_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_actor and active for share;
  if coalesce(v_actor_role,'') not in ('owner','admin') then raise exception 'forbidden'; end if;
  if p_actor=p_user then raise exception 'cannot_change_self'; end if;
  if not exists(select 1 from public.profiles where id=p_user and deleted_at is null) then raise exception 'not_found'; end if;
  select role into v_old_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_user for update;
  if v_old_role in ('owner','admin') then raise exception 'authority_required'; end if;
  if v_old_role is null and not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_user) then raise exception 'not_found'; end if;
  if v_old_role='staff' and exists(select 1 from public.appointments
    where salon_id=p_salon and staff_id=p_user and status in ('pending','confirmed') and starts_at>now()) then
    raise exception 'has_future_appointments';
  end if;
  select count(distinct x) into v_requested from unnest(coalesce(p_branch_ids,'{}'::uuid[])) x;
  select count(*) into v_valid from public.salon_branches b
  where b.salon_id=p_salon and b.active and b.id=any(coalesce(p_branch_ids,'{}'::uuid[]));
  if p_active and (v_requested=0 or v_requested<>v_valid) then raise exception 'invalid_branches'; end if;
  delete from public.salon_customers where salon_id=p_salon and customer_id=p_user;
  insert into public.salon_memberships(salon_id,user_id,role,active)
  values(p_salon,p_user,'receptionist',p_active)
  on conflict(salon_id,user_id) do update set role='receptionist',active=excluded.active;
  update public.staff_profiles set active=false where salon_id=p_salon and user_id=p_user;
  update public.salon_branch_assignments set active=false where salon_id=p_salon and user_id=p_user;
  if p_active then
    insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active)
    select p_salon,b.id,p_user,p_actor,true from public.salon_branches b
    where b.salon_id=p_salon and b.active and b.id=any(p_branch_ids)
    on conflict(salon_id,branch_id,user_id) do update set active=true,assigned_by=excluded.assigned_by;
  end if;
  select count(*) into v_other_memberships from public.salon_memberships
  where user_id=p_user and active and salon_id<>p_salon;
  if v_other_memberships=0 then update public.profiles set role='receptionist' where id=p_user; end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,case when p_active then 'receptionist.access.granted' else 'receptionist.access.revoked' end,
    'salon_membership',p_user::text,
    jsonb_build_object('role','receptionist','branch_ids',case when p_active then to_jsonb(p_branch_ids) else '[]'::jsonb end,
      'previous_role',v_old_role,'active',p_active));
end;
$fn$;
revoke all on function public.provision_receptionist_access(uuid,uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function public.provision_receptionist_access(uuid,uuid,uuid,uuid[],boolean) to service_role;