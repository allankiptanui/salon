-- Atomically transition QR queue entries and release any linked appointment hold.
begin;

create or replace function public.transition_walkin_queue_entry(
  p_actor uuid,
  p_salon uuid,
  p_queue_entry uuid,
  p_action text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_entry public.walk_in_queue_entries%rowtype;
  v_next_status text;
  v_now timestamptz := now();
begin
  if p_action is null or p_action not in ('call','return_to_queue','left','cancel') then
    raise exception 'invalid_queue_action';
  end if;

  if not public.has_salon_membership(
    p_actor,p_salon,array['owner','admin','manager','receptionist']
  ) then
    raise exception 'forbidden';
  end if;

  select * into v_entry
  from public.walk_in_queue_entries
  where id=p_queue_entry and salon_id=p_salon
  for update;

  if not found then
    raise exception 'queue_entry_not_found';
  end if;

  if not (
    public.has_salon_membership(p_actor,p_salon,array['owner','admin'])
    or exists (
      select 1 from public.salon_branch_assignments a
      where a.salon_id=p_salon and a.user_id=p_actor
        and a.branch_id=v_entry.branch_id and a.active
    )
  ) then
    raise exception 'forbidden';
  end if;

  if (p_action='call' and v_entry.status<>'waiting')
    or (p_action='return_to_queue' and v_entry.status not in ('called','offered'))
    or (p_action in ('left','cancel') and v_entry.status not in ('waiting','called','offered')) then
    raise exception 'invalid_queue_transition';
  end if;

  v_next_status := case p_action
    when 'call' then 'called'
    when 'return_to_queue' then 'waiting'
    when 'left' then 'left'
    else 'cancelled'
  end;

  update public.walk_in_queue_entries
  set status=v_next_status,
      called_at=case when p_action='call' then v_now else called_at end,
      updated_at=v_now
  where id=v_entry.id and salon_id=p_salon;

  if v_entry.status='offered' and p_action in ('return_to_queue','left','cancel') then
    update public.appointment_slot_holds
    set status='released',updated_at=v_now
    where queue_entry_id=v_entry.id and salon_id=p_salon and status='held';

    update public.walk_in_booking_invites
    set expires_at=least(expires_at,v_now)
    where queue_entry_id=v_entry.id and salon_id=p_salon and consumed_at is null;
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(
    p_actor,p_salon,'walk_in_queue.'||p_action,'walk_in_queue_entry',v_entry.id::text,
    jsonb_build_object('branch_id',v_entry.branch_id,'from',v_entry.status,'to',v_next_status)
  );

  if v_entry.customer_id is not null then
    insert into public.notifications(user_id,salon_id,title,body)
    values(
      v_entry.customer_id,p_salon,
      case when p_action='call' then 'Reception is calling you' else 'Queue status updated' end,
      case when p_action='call'
        then 'Please return to reception. Your queue number has been called.'
        else 'Your queue status is now '||replace(v_next_status,'_',' ')||'.'
      end
    );
  end if;

  return jsonb_build_object(
    'id',v_entry.id,'branchId',v_entry.branch_id,
    'previousStatus',v_entry.status,'status',v_next_status
  );
end;
$function$;

revoke all on function public.transition_walkin_queue_entry(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.transition_walkin_queue_entry(uuid,uuid,uuid,text) to service_role;

commit;
