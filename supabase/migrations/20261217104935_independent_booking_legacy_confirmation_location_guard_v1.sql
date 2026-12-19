
revoke all on function private.resolve_independent_mobile_service_area(uuid,uuid,extensions.geography) from public,anon,authenticated;

create or replace function public.confirm_independent_booking(
  p_hold_id uuid,
  p_notes text default null,
  p_provider_location_id uuid default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.confirm_independent_booking_v2(
    p_hold_id,p_notes,'studio',p_provider_location_id,
    null,null,null,null,null
  );
$function$;
revoke all on function public.confirm_independent_booking(uuid,text,uuid) from public;
grant execute on function public.confirm_independent_booking(uuid,text,uuid) to authenticated;
