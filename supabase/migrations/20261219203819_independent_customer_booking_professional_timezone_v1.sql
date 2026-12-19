-- Include each professional's timezone in the customer booking read model.
create or replace function private.get_my_independent_bookings(
  p_status text default null,p_from timestamptz default null,p_to timestamptz default null,
  p_limit integer default 50,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.role='customer' and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_customer_account_required';
  end if;
  if p_status is not null and p_status not in ('pending','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'invalid_booking_status_filter';
  end if;
  if p_from is not null and p_to is not null and p_from>=p_to then raise exception 'invalid_booking_date_range'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at desc,x.id),'[]'::jsonb)
  into v_result
  from (
    select a.id,a.provider_account_id,a.professional_profile_id,
      pp.display_name as professional_name,pp.headline as professional_headline,
      pp.timezone as professional_timezone,
      a.independent_service_id,a.service_name_snapshot,a.starts_at,a.ends_at,
      a.status,a.price_minor,a.currency_code,a.delivery_mode,
      a.location_label_snapshot,a.travel_fee_minor_snapshot,
      a.cancellation_reason,a.service_started_at,a.service_ended_at,
      a.created_at,a.updated_at,
      coalesce(bp.cancellation_notice_hours,24) as cancellation_notice_hours,
      coalesce(bp.reschedule_notice_hours,24) as reschedule_notice_hours
    from public.independent_appointments a
    join public.professional_profiles pp on pp.id=a.professional_profile_id
      and pp.provider_account_id=a.provider_account_id
    left join public.professional_booking_policies bp on bp.professional_profile_id=a.professional_profile_id
    where a.customer_id=v_actor
      and (p_status is null or a.status=p_status)
      and (p_from is null or a.starts_at>=p_from)
      and (p_to is null or a.starts_at<p_to)
    order by a.starts_at desc,a.id
    limit least(greatest(coalesce(p_limit,50),1),100)
    offset greatest(coalesce(p_offset,0),0)
  ) x;
  return v_result;
end;
$function$;
revoke all on function private.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) from public,anon;
grant execute on function private.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) to authenticated;