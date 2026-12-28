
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
 if not exists(select 1 from public.provider_accounts pa where pa.id=p_provider_account_id and pa.provider_type='independent' and pa.status='active') then
   raise exception 'independent_provider_account_not_found';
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
