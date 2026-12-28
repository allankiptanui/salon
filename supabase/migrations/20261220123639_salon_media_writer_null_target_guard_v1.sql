create or replace function public.set_salon_media_target_for_actor(
  p_actor uuid,
  p_salon_id uuid,
  p_target text,
  p_entity_id uuid,
  p_path text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text;
  v_branch_id uuid;
  v_old_path text;
begin
  if p_actor is null or p_salon_id is null or p_entity_id is null
     or p_target is null or p_target not in ('service','staff') then
    raise exception 'invalid_media_target' using errcode = '22023';
  end if;

  perform 1
  from public.profiles p
  where p.id = p_actor
    and p.suspended_at is null
    and p.deleted_at is null
  for share;

  if not found then
    raise exception 'inactive_actor' using errcode = '42501';
  end if;

  select m.role into v_role
  from public.salon_memberships m
  join public.salons s on s.id = m.salon_id
  where m.salon_id = p_salon_id
    and m.user_id = p_actor
    and m.active
    and s.active
    and m.role in ('owner','admin','manager')
  for share of m, s;

  if not found then
    raise exception 'salon_access_required' using errcode = '42501';
  end if;

  if p_target = 'service' then
    select ss.branch_id, ss.image_path
      into v_branch_id, v_old_path
    from public.salon_services ss
    where ss.id = p_entity_id
      and ss.salon_id = p_salon_id
      and ss.deleted_at is null
    for update;

    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;

    if p_path is not null and (
      length(p_path) > 200
      or p_path like '%..%'
      or p_path !~ ('^' || p_salon_id::text || '/services/' || p_entity_id::text || '/[0-9a-f-]+\.(jpg|png|webp)$')
    ) then
      raise exception 'invalid_path' using errcode = '22023';
    end if;
  else
    select sp.branch_id, sp.photo_path
      into v_branch_id, v_old_path
    from public.staff_profiles sp
    where sp.user_id = p_entity_id
      and sp.salon_id = p_salon_id
    for update;

    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;

    if p_path is not null and (
      length(p_path) > 200
      or p_path like '%..%'
      or p_path !~ ('^' || p_salon_id::text || '/staff/' || p_entity_id::text || '/[0-9a-f-]+\.(jpg|png|webp)$')
    ) then
      raise exception 'invalid_path' using errcode = '22023';
    end if;
  end if;

  if v_role = 'manager' then
    if v_branch_id is null then
      raise exception 'branch_scope_required' using errcode = '42501';
    end if;
    perform 1
    from public.salon_branches b
    join public.salon_branch_assignments ba
      on ba.salon_id = b.salon_id
     and ba.branch_id = b.id
    where b.id = v_branch_id
      and b.salon_id = p_salon_id
      and b.active
      and ba.user_id = p_actor
      and ba.active
    for share of b, ba;
    if not found then
      raise exception 'branch_scope_required' using errcode = '42501';
    end if;
  end if;

  if p_target = 'service' then
    update public.salon_services
       set image_path = p_path
     where id = p_entity_id
       and salon_id = p_salon_id
       and branch_id is not distinct from v_branch_id;
  else
    update public.staff_profiles
       set photo_path = p_path
     where user_id = p_entity_id
       and salon_id = p_salon_id
       and branch_id is not distinct from v_branch_id;
  end if;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (
    p_actor, p_salon_id,
    'media.' || p_target || case when p_path is null then '.delete' else '.upload' end,
    p_target, p_entity_id::text,
    jsonb_build_object('branch_id', v_branch_id, 'old_path', v_old_path, 'new_path', p_path)
  );
  return v_old_path;
end;
$function$;

revoke all on function public.set_salon_media_target_for_actor(uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.set_salon_media_target_for_actor(uuid,uuid,text,uuid,text) to service_role;