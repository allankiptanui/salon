-- Keep public read RPCs SECURITY INVOKER and move privileged reads behind private guards.
create or replace function private.get_independent_provider_reschedule_requests(p_provider_account_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_account_required';
  end if;
  if not exists(select 1 from public.provider_accounts a
    where a.id=p_provider_account_id and a.provider_type='independent' and a.status='active')
    or not private.provider_account_can_manage_professionals(p_provider_account_id) then
    raise exception 'forbidden';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'appointment_id',r.independent_appointment_id,
    'customer_name',coalesce(p.full_name,'Customer'),
    'service_name',a.service_name_snapshot,'old_starts_at',r.old_starts_at,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,
    'reason',r.reason,'expires_at',r.expires_at
  ) order by r.created_at),'[]'::jsonb)
  into v_result
  from public.independent_booking_reschedule_requests r
  join public.independent_appointments a on a.id=r.independent_appointment_id
  join public.profiles p on p.id=a.customer_id
  where r.provider_account_id=p_provider_account_id and r.status='pending'
    and r.expires_at>now() and a.status='confirmed';
  return v_result;
end;
$function$;
revoke all on function private.get_independent_provider_reschedule_requests(uuid) from public,anon;
grant execute on function private.get_independent_provider_reschedule_requests(uuid) to authenticated;

create or replace function public.get_independent_provider_reschedule_requests(p_provider_account_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $function$
  select private.get_independent_provider_reschedule_requests(p_provider_account_id);
$function$;
revoke all on function public.get_independent_provider_reschedule_requests(uuid) from public,anon;
grant execute on function public.get_independent_provider_reschedule_requests(uuid) to authenticated;

create or replace function private.get_my_independent_booking_reschedule_requests()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.role='customer' and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_customer_account_required';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'appointment_id',r.independent_appointment_id,
    'status',case when r.status='pending' and r.expires_at<=now() then 'expired' else r.status end,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,
    'expires_at',r.expires_at
  )),'[]'::jsonb)
  into v_result
  from public.independent_booking_reschedule_requests r
  where r.requested_by=v_actor and r.status in ('pending','accepted','declined','expired','cancelled');
  return v_result;
end;
$function$;
revoke all on function private.get_my_independent_booking_reschedule_requests() from public,anon;
grant execute on function private.get_my_independent_booking_reschedule_requests() to authenticated;

create or replace function public.get_my_independent_booking_reschedule_requests()
returns jsonb language sql stable security invoker set search_path=''
as $function$
  select private.get_my_independent_booking_reschedule_requests();
$function$;
revoke all on function public.get_my_independent_booking_reschedule_requests() from public,anon;
grant execute on function public.get_my_independent_booking_reschedule_requests() to authenticated;