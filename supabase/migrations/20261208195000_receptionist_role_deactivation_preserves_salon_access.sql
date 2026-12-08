create or replace function public.provision_receptionist_access(
  p_actor uuid, p_salon uuid, p_user uuid, p_branch_ids uuid[], p_active boolean default true
) returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_actor_role text;
  v_old_role text;
  v_requested integer;
  v_valid integer;
  v_other_memberships integer;
  v_previous_branch_ids uuid[];
begin
  select role into v_actor_role
  from public.salon_memberships
  where salon_id = p_salon and user_id = p_actor and active
  for share;

  if coalesce(v_actor_role, '') not in ('owner', 'admin') then
    raise exception 'forbidden';
  end if;
  if p_actor = p_user then raise exception 'cannot_change_self'; end if;
  if not exists (select 1 from public.profiles where id = p_user and deleted_at is null) then
    raise exception 'not_found';
  end if;

  select role into v_old_role
  from public.salon_memberships
  where salon_id = p_salon and user_id = p_user
  for update;

  if v_old_role in ('owner', 'admin') then raise exception 'authority_required'; end if;

  if v_old_role is null and not exists (
    select 1 from public.salon_customers
    where salon_id = p_salon and customer_id = p_user
  ) then
    raise exception 'not_found';
  end if;

  select coalesce(array_agg(branch_id) filter (where active), '{}'::uuid[])
  into v_previous_branch_ids
  from public.salon_branch_assignments
  where salon_id = p_salon and user_id = p_user;

  if not p_active then
    if v_old_role = 'receptionist' then
      delete from public.salon_branch_assignments
      where salon_id = p_salon and user_id = p_user;

      delete from public.salon_memberships
      where salon_id = p_salon and user_id = p_user;

      insert into public.salon_customers (salon_id, customer_id, active)
      values (p_salon, p_user, true)
      on conflict (salon_id, customer_id) do update set active = true;

      update public.staff_profiles
      set active = false
      where salon_id = p_salon and user_id = p_user;

      select count(*) into v_other_memberships
      from public.salon_memberships
      where user_id = p_user and active and salon_id <> p_salon;

      if v_other_memberships = 0 then
        update public.profiles set role = 'customer' where id = p_user;
      end if;

      insert into public.audit_logs (actor_id, salon_id, action, entity, entity_id, meta)
      values (
        p_actor, p_salon, 'receptionist.access.revoked', 'salon_membership', p_user::text,
        jsonb_build_object(
          'previous_role', v_old_role,
          'role', 'customer',
          'active', false,
          'salon_access_preserved', true,
          'previous_branch_ids', to_jsonb(v_previous_branch_ids)
        )
      );
      return;
    end if;

    -- An account that is already a customer has no receptionist role to remove.
    if v_old_role is null then return; end if;
    raise exception 'not_receptionist';
  end if;

  if v_old_role = 'staff' and exists (
    select 1 from public.appointments
    where salon_id = p_salon and staff_id = p_user
      and status in ('pending', 'confirmed') and starts_at > now()
  ) then
    raise exception 'has_future_appointments';
  end if;

  select count(distinct x) into v_requested
  from unnest(coalesce(p_branch_ids, '{}'::uuid[])) x;
  select count(*) into v_valid
  from public.salon_branches b
  where b.salon_id = p_salon and b.active
    and b.id = any(coalesce(p_branch_ids, '{}'::uuid[]));

  if v_requested = 0 or v_requested <> v_valid then
    raise exception 'invalid_branches';
  end if;

  delete from public.salon_customers
  where salon_id = p_salon and customer_id = p_user;

  insert into public.salon_memberships (salon_id, user_id, role, active)
  values (p_salon, p_user, 'receptionist', true)
  on conflict (salon_id, user_id)
  do update set role = 'receptionist', active = true;

  update public.staff_profiles
  set active = false
  where salon_id = p_salon and user_id = p_user;

  update public.salon_branch_assignments
  set active = false
  where salon_id = p_salon and user_id = p_user;

  insert into public.salon_branch_assignments (salon_id, branch_id, user_id, assigned_by, active)
  select p_salon, b.id, p_user, p_actor, true
  from public.salon_branches b
  where b.salon_id = p_salon and b.active
    and b.id = any(coalesce(p_branch_ids, '{}'::uuid[]))
  on conflict (salon_id, branch_id, user_id)
  do update set active = true, assigned_by = excluded.assigned_by;

  select count(*) into v_other_memberships
  from public.salon_memberships
  where user_id = p_user and active and salon_id <> p_salon;

  if v_other_memberships = 0 then
    update public.profiles set role = 'receptionist' where id = p_user;
  end if;

  insert into public.audit_logs (actor_id, salon_id, action, entity, entity_id, meta)
  values (
    p_actor, p_salon, 'receptionist.access.granted', 'salon_membership', p_user::text,
    jsonb_build_object(
      'role', 'receptionist',
      'branch_ids', to_jsonb(p_branch_ids),
      'previous_role', v_old_role,
      'active', true,
      'salon_membership_active', true
    )
  );
end;
$fn$;

revoke all on function public.provision_receptionist_access(uuid, uuid, uuid, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.provision_receptionist_access(uuid, uuid, uuid, uuid[], boolean) to service_role;
