-- 0053: make cancellation status, reason, follow-up context and audit event atomic.
-- This migration is intentionally committed for local application/testing; it is not
-- applied to the connected Supabase project as part of this no-deployment task.
begin;

create or replace function public.set_appointment_status_with_reason_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_id uuid,
  p_status text,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_branch uuid;
  v_role text;
begin
  if p_status <> 'cancelled' then
    raise exception 'invalid_status';
  end if;

  select role into v_role
  from public.salon_memberships
  where salon_id = p_salon and user_id = p_actor and active;

  if v_role = 'staff' and length(coalesce(v_reason, '')) < 8 then
    raise exception 'reason_required';
  end if;
  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'reason_too_long';
  end if;

  select branch_id into v_branch
  from public.appointments
  where id = p_id and salon_id = p_salon
  for update;
  if not found then
    raise exception 'not_found';
  end if;

  -- Existing RPC enforces appointment ownership, role/branch scope, legal
  -- transition, payment and timing rules, and emits core status notifications.
  perform public.set_appointment_status_for_salon(p_actor, p_salon, p_id, p_status);

  update public.appointments
  set cancellation_reason = v_reason, updated_at = now()
  where id = p_id and salon_id = p_salon;

  update public.appointment_followups
  set reason = v_reason, updated_at = now()
  where salon_id = p_salon
    and appointment_id = p_id
    and status in ('open', 'awaiting_manager', 'awaiting_stylist');

  if v_reason is not null then
    insert into public.appointment_workflow_events(
      salon_id, appointment_id, actor_id, event_type, reason, metadata
    ) values (
      p_salon, p_id, p_actor, 'cancellation_reason_recorded', v_reason,
      jsonb_build_object('source_role', coalesce(v_role, 'customer'), 'branch_id', v_branch)
    );
  end if;
end;
$function$;

revoke all on function public.set_appointment_status_with_reason_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.set_appointment_status_with_reason_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;
