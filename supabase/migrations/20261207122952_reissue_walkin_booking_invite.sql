-- Allow reception to recover a lost walk-in invitation without extending the slot hold.
begin;

create or replace function public.reissue_walkin_booking_invite(
  p_actor uuid,
  p_salon uuid,
  p_queue_entry uuid,
  p_invite_token_hash text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_entry public.walk_in_queue_entries%rowtype;
  v_hold public.appointment_slot_holds%rowtype;
  v_invite_id uuid;
begin
  if p_invite_token_hash is null or length(p_invite_token_hash)<>64 then
    raise exception 'invalid_invite_token';
  end if;
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','receptionist']) then
    raise exception 'forbidden';
  end if;

  select * into v_entry
  from public.walk_in_queue_entries
  where id=p_queue_entry and salon_id=p_salon
  for update;
  if not found then raise exception 'queue_entry_not_found'; end if;
  if v_entry.status<>'offered' or v_entry.appointment_id is not null then
    raise exception 'invalid_queue_transition';
  end if;
  if not (
    public.has_salon_membership(p_actor,p_salon,array['owner','admin'])
    or exists(select 1 from public.salon_branch_assignments a
      where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=v_entry.branch_id and a.active)
  ) then raise exception 'forbidden'; end if;

  select * into v_hold
  from public.appointment_slot_holds h
  where h.queue_entry_id=v_entry.id and h.salon_id=p_salon
    and h.status='held' and h.expires_at>now()
  order by h.created_at desc
  limit 1
  for update;
  if not found then raise exception 'slot_hold_expired'; end if;

  -- Invalidate any previously issued unclaimed token, but preserve the original expiry.
  update public.walk_in_booking_invites
  set expires_at=least(expires_at,now())
  where queue_entry_id=v_entry.id and salon_id=p_salon and consumed_at is null;

  insert into public.walk_in_booking_invites(
    salon_id,queue_entry_id,slot_hold_id,token_hash,expires_at
  ) values(p_salon,v_entry.id,v_hold.id,p_invite_token_hash,v_hold.expires_at)
  returning id into v_invite_id;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'walk_in_queue.invite_reissued','walk_in_queue_entry',v_entry.id::text,
    jsonb_build_object('branch_id',v_entry.branch_id,'slot_hold_id',v_hold.id,'expires_at',v_hold.expires_at));

  return jsonb_build_object(
    'invite_id',v_invite_id,'hold_id',v_hold.id,'expires_at',v_hold.expires_at,
    'starts_at',v_hold.starts_at,'ends_at',v_hold.ends_at
  );
end;
$function$;

revoke all on function public.reissue_walkin_booking_invite(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.reissue_walkin_booking_invite(uuid,uuid,uuid,text) to service_role;

commit;
