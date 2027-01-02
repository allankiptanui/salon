-- Permit salon staff (stylists) to receive branch assignments through the
-- same owner/admin-controlled workflow used for managers and receptionists.
-- Inventory authorization continues to require an active assignment for the
-- exact branch; this does not grant cross-branch access or approval powers.

create or replace function public.set_salon_branch_assignment_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_user uuid,
  p_branch uuid,
  p_active boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_target_role text;
  v_existing_id uuid;
  v_existing_active boolean;
  v_assignment_id uuid;
  v_active_count integer;
begin
  if p_actor is null or p_salon is null or p_user is null or p_branch is null or p_active is null then
    raise exception 'invalid_assignment';
  end if;

  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then
    raise exception 'forbidden';
  end if;
  if p_actor = p_user then
    raise exception 'cannot_change_self';
  end if;

  select m.role into v_target_role
  from public.salon_memberships m
  where m.salon_id=p_salon
    and m.user_id=p_user
    and m.active
  for update;

  if not found or v_target_role not in ('manager','receptionist','staff') then
    raise exception 'not_found';
  end if;

  perform 1
  from public.salon_branches b
  where b.id=p_branch
    and b.salon_id=p_salon
    and b.active
  for share;

  if not found then
    raise exception 'branch_not_found';
  end if;

  perform 1
  from public.salon_branch_assignments a
  where a.salon_id=p_salon
    and a.user_id=p_user
    and a.active
  for update;

  select a.id,a.active
    into v_existing_id,v_existing_active
  from public.salon_branch_assignments a
  where a.salon_id=p_salon
    and a.user_id=p_user
    and a.branch_id=p_branch
  for update;

  if found and v_existing_active = p_active then
    return v_existing_id;
  end if;

  if not p_active then
    if not found then
      raise exception 'not_found';
    end if;

    select count(*) into v_active_count
    from public.salon_branch_assignments a
    where a.salon_id=p_salon
      and a.user_id=p_user
      and a.active;

    if v_active_count <= 1 then
      raise exception 'last_branch_access';
    end if;

    update public.salon_branch_assignments
    set active=false,assigned_by=p_actor
    where id=v_existing_id
    returning id into v_assignment_id;
  elsif found then
    update public.salon_branch_assignments
    set active=true,assigned_by=p_actor
    where id=v_existing_id
    returning id into v_assignment_id;
  else
    insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active)
    values(p_salon,p_branch,p_user,p_actor,true)
    on conflict(salon_id,branch_id,user_id)
    do update set active=true,assigned_by=excluded.assigned_by
    returning id into v_assignment_id;
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(
    p_actor,p_salon,
    case when p_active then 'access.branch_restored' else 'access.branch_deactivated' end,
    'salon_branch_assignment',v_assignment_id::text,
    jsonb_build_object('user_id',p_user,'branch_id',p_branch,'role',v_target_role)
  );

  return v_assignment_id;
end;
$function$;
