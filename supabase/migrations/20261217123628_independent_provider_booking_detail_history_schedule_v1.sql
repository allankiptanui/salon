
create or replace function private.get_independent_provider_booking_detail(
  p_provider_account_id uuid,
  p_appointment_id uuid
) returns jsonb
language plpgsql stable security definer
set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.profiles p where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
   raise exception 'active_account_required';
 end if;
 if not public.provider_account_has_access(p_provider_account_id) then raise exception 'forbidden'; end if;
 select jsonb_build_object(
   'booking',jsonb_build_object(
     'id',a.id,'provider_account_id',a.provider_account_id,
     'professional_profile_id',a.professional_profile_id,'professional_name',pp.display_name,
     'service_id',a.independent_service_id,'service_name',a.service_name_snapshot,
     'starts_at',a.starts_at,'ends_at',a.ends_at,'status',a.status,
     'duration_minutes',a.duration_minutes_snapshot,'price_minor',a.price_minor,
     'currency_code',a.currency_code,'notes',a.notes,'delivery_mode',a.delivery_mode,
     'location_label',a.location_label_snapshot,'travel_fee_minor',a.travel_fee_minor_snapshot,
     'cancellation_reason',a.cancellation_reason,'service_started_at',a.service_started_at,
     'service_ended_at',a.service_ended_at,'created_at',a.created_at,'updated_at',a.updated_at,
     'customer',jsonb_build_object('id',c.id,'full_name',c.full_name,'phone',c.phone,'email',c.email)
   ),
   'events',coalesce((
     select jsonb_agg(jsonb_build_object(
       'id',e.id,'event_type',e.event_type,'from_status',e.from_status,
       'to_status',e.to_status,'reason',e.reason,'created_at',e.created_at,
       'actor_name',actor.full_name
     ) order by e.created_at,e.id)
     from public.independent_appointment_events e
     left join public.profiles actor on actor.id=e.actor_id
     where e.independent_appointment_id=a.id
   ),'[]'::jsonb)
 ) into v_result
 from public.independent_appointments a
 join public.professional_profiles pp on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
 join public.profiles c on c.id=a.customer_id
 where a.id=p_appointment_id and a.provider_account_id=p_provider_account_id;
 if v_result is null then raise exception 'appointment_not_found'; end if;
 return v_result;
end;
$$;

create or replace function public.get_independent_provider_booking_detail(
 p_provider_account_id uuid,p_appointment_id uuid
) returns jsonb
language sql stable security invoker set search_path=''
as $$ select private.get_independent_provider_booking_detail(p_provider_account_id,p_appointment_id); $$;

create or replace function private.get_my_independent_booking_detail(
 p_appointment_id uuid
) returns jsonb
language plpgsql stable security definer
set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.profiles p where p.id=v_actor and p.role='customer' and p.suspended_at is null and p.deleted_at is null) then
   raise exception 'active_customer_account_required';
 end if;
 select jsonb_build_object(
   'booking',jsonb_build_object(
     'id',a.id,'professional_name',pp.display_name,'professional_headline',pp.headline,
     'service_name',a.service_name_snapshot,'starts_at',a.starts_at,'ends_at',a.ends_at,
     'status',a.status,'duration_minutes',a.duration_minutes_snapshot,
     'price_minor',a.price_minor,'currency_code',a.currency_code,
     'delivery_mode',a.delivery_mode,'location_label',a.location_label_snapshot,
     'travel_fee_minor',a.travel_fee_minor_snapshot,'cancellation_reason',a.cancellation_reason,
     'service_started_at',a.service_started_at,'service_ended_at',a.service_ended_at,
     'created_at',a.created_at,'updated_at',a.updated_at
   ),
   'events',coalesce((
     select jsonb_agg(jsonb_build_object(
       'event_type',e.event_type,'from_status',e.from_status,'to_status',e.to_status,
       'reason',e.reason,'created_at',e.created_at
     ) order by e.created_at,e.id)
     from public.independent_appointment_events e
     where e.independent_appointment_id=a.id
   ),'[]'::jsonb)
 ) into v_result
 from public.independent_appointments a
 join public.professional_profiles pp on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
 where a.id=p_appointment_id and a.customer_id=v_actor;
 if v_result is null then raise exception 'appointment_not_found'; end if;
 return v_result;
end;
$$;

create or replace function public.get_my_independent_booking_detail(
 p_appointment_id uuid
) returns jsonb
language sql stable security invoker set search_path=''
as $$ select private.get_my_independent_booking_detail(p_appointment_id); $$;

create or replace function private.get_independent_provider_schedule_summary(
 p_provider_account_id uuid,
 p_from_date date,
 p_to_date date,
 p_timezone text default 'Africa/Nairobi',
 p_professional_profile_id uuid default null
) returns jsonb
language plpgsql stable security definer
set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.profiles p where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
   raise exception 'active_account_required';
 end if;
 if not public.provider_account_has_access(p_provider_account_id) then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.provider_accounts pa where pa.id=p_provider_account_id and pa.provider_type='independent' and pa.status='active') then
   raise exception 'independent_provider_account_not_found';
 end if;
 if p_from_date is null or p_to_date is null or p_to_date < p_from_date or p_to_date > p_from_date + 30 then
   raise exception 'schedule_range_must_be_1_to_31_days';
 end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=p_timezone) then raise exception 'invalid_timezone'; end if;
 if p_professional_profile_id is not null and not exists(
   select 1 from public.professional_profiles pp where pp.id=p_professional_profile_id and pp.provider_account_id=p_provider_account_id
 ) then raise exception 'professional_not_in_provider_account'; end if;

 select coalesce(jsonb_agg(jsonb_build_object(
   'local_date',d.local_date,
   'total',d.total,
   'pending',d.pending,
   'confirmed',d.confirmed,
   'in_service',d.in_service,
   'completed',d.completed,
   'cancelled',d.cancelled,
   'no_show',d.no_show,
   'completed_value_by_currency',d.completed_value_by_currency
 ) order by d.local_date),'[]'::jsonb)
 into v_result
 from (
   select (a.starts_at at time zone p_timezone)::date as local_date,
     count(*)::integer as total,
     count(*) filter(where a.status='pending')::integer as pending,
     count(*) filter(where a.status='confirmed')::integer as confirmed,
     count(*) filter(where a.status='in_service')::integer as in_service,
     count(*) filter(where a.status='completed')::integer as completed,
     count(*) filter(where a.status='cancelled')::integer as cancelled,
     count(*) filter(where a.status='no_show')::integer as no_show,
     coalesce((
       select jsonb_agg(jsonb_build_object('currency_code',x.currency_code,'amount_minor',x.amount_minor))
       from (
         select a2.currency_code,sum(a2.price_minor)::bigint as amount_minor
         from public.independent_appointments a2
         where a2.provider_account_id=p_provider_account_id
           and a2.status='completed'
           and (a2.starts_at at time zone p_timezone)::date=(a.starts_at at time zone p_timezone)::date
           and (p_professional_profile_id is null or a2.professional_profile_id=p_professional_profile_id)
         group by a2.currency_code
       ) x
     ),'[]'::jsonb) as completed_value_by_currency
   from public.independent_appointments a
   where a.provider_account_id=p_provider_account_id
     and (a.starts_at at time zone p_timezone)::date between p_from_date and p_to_date
     and (p_professional_profile_id is null or a.professional_profile_id=p_professional_profile_id)
   group by (a.starts_at at time zone p_timezone)::date
 ) d;
 return v_result;
end;
$$;

create or replace function public.get_independent_provider_schedule_summary(
 p_provider_account_id uuid,p_from_date date,p_to_date date,
 p_timezone text default 'Africa/Nairobi',p_professional_profile_id uuid default null
) returns jsonb
language sql stable security invoker set search_path=''
as $$ select private.get_independent_provider_schedule_summary(
 p_provider_account_id,p_from_date,p_to_date,p_timezone,p_professional_profile_id
); $$;

revoke all on function private.get_independent_provider_booking_detail(uuid,uuid) from public,anon,authenticated;
revoke all on function private.get_my_independent_booking_detail(uuid) from public,anon,authenticated;
revoke all on function private.get_independent_provider_schedule_summary(uuid,date,date,text,uuid) from public,anon,authenticated;
grant execute on function private.get_independent_provider_booking_detail(uuid,uuid) to authenticated;
grant execute on function private.get_my_independent_booking_detail(uuid) to authenticated;
grant execute on function private.get_independent_provider_schedule_summary(uuid,date,date,text,uuid) to authenticated;

revoke all on function public.get_independent_provider_booking_detail(uuid,uuid) from public,anon;
revoke all on function public.get_my_independent_booking_detail(uuid) from public,anon;
revoke all on function public.get_independent_provider_schedule_summary(uuid,date,date,text,uuid) from public,anon;
grant execute on function public.get_independent_provider_booking_detail(uuid,uuid) to authenticated;
grant execute on function public.get_my_independent_booking_detail(uuid) to authenticated;
grant execute on function public.get_independent_provider_schedule_summary(uuid,date,date,text,uuid) to authenticated;
