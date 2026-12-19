
create or replace function private.compute_independent_booking_slots(
 p_professional_profile_id uuid,
 p_independent_service_id uuid,
 p_date date
)
returns table(slot timestamptz)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
 v_provider_id uuid;
 v_timezone text;
 v_duration integer;
 v_before integer;
 v_after integer;
begin
 if (select auth.uid()) is null then
   raise exception 'authentication_required';
 end if;

 select p.provider_account_id,p.timezone
 into v_provider_id,v_timezone
 from public.professional_profiles p
 join public.provider_accounts a on a.id=p.provider_account_id and a.status='active'
 where p.id=p_professional_profile_id
   and p.publication_status='published';

 if not found then return; end if;
 if not exists(select 1 from pg_timezone_names where name=v_timezone) then
   raise exception 'professional_timezone_invalid';
 end if;

 select s.duration_minutes,s.buffer_before_minutes,s.buffer_after_minutes
 into v_duration,v_before,v_after
 from public.independent_services s
 where s.id=p_independent_service_id
   and s.professional_profile_id=p_professional_profile_id
   and s.provider_account_id=v_provider_id
   and s.active
   and s.publication_status='published';

 if not found then return; end if;
 if p_date < (now() at time zone v_timezone)::date then return; end if;

 return query
 with windows as (
   select
     (p_date+e.start_time) at time zone v_timezone as window_start,
     (p_date+e.end_time) at time zone v_timezone as window_end
   from public.professional_availability_exceptions e
   where e.professional_profile_id=p_professional_profile_id
     and e.exception_date=p_date
     and e.exception_type='custom_hours'
   union all
   select
     (p_date+r.start_time) at time zone v_timezone,
     (p_date+r.end_time) at time zone v_timezone
   from public.professional_availability_rules r
   where r.professional_profile_id=p_professional_profile_id
     and r.weekday=extract(dow from p_date)::integer
     and r.active
     and not exists (
       select 1 from public.professional_availability_exceptions e
       where e.professional_profile_id=p_professional_profile_id
         and e.exception_date=p_date
     )
 ),
 candidates as (
   select g as candidate_start,
          g+(v_duration*interval '1 minute') as candidate_end,
          w.window_start,w.window_end
   from windows w
   cross join lateral generate_series(
     w.window_start+(v_before*interval '1 minute'),
     w.window_end-(v_duration*interval '1 minute')-(v_after*interval '1 minute'),
     interval '30 minutes'
   ) g
 )
 select c.candidate_start
 from candidates c
 where c.candidate_start>now()
   and c.candidate_start-(v_before*interval '1 minute')>=c.window_start
   and c.candidate_end+(v_after*interval '1 minute')<=c.window_end
   and not exists (
     select 1 from public.professional_time_off t
     where t.professional_profile_id=p_professional_profile_id
       and t.status='approved'
       and tstzrange(t.starts_at,t.ends_at,'[)') &&
           tstzrange(
             c.candidate_start-(v_before*interval '1 minute'),
             c.candidate_end+(v_after*interval '1 minute'),
             '[)'
           )
   )
   and not exists (
     select 1 from public.independent_appointments a
     where a.professional_profile_id=p_professional_profile_id
       and a.status in ('pending','confirmed','in_service')
       and tstzrange(a.busy_starts_at,a.busy_ends_at,'[)') &&
           tstzrange(
             c.candidate_start-(v_before*interval '1 minute'),
             c.candidate_end+(v_after*interval '1 minute'),
             '[)'
           )
   )
   and not exists (
     select 1 from public.independent_appointment_slot_holds h
     where h.professional_profile_id=p_professional_profile_id
       and h.status='held'
       and h.expires_at>now()
       and tstzrange(h.busy_starts_at,h.busy_ends_at,'[)') &&
           tstzrange(
             c.candidate_start-(v_before*interval '1 minute'),
             c.candidate_end+(v_after*interval '1 minute'),
             '[)'
           )
   )
 order by c.candidate_start;
end;
$$;
revoke all on function private.compute_independent_booking_slots(uuid,uuid,date) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.compute_independent_booking_slots(uuid,uuid,date) to authenticated;

create or replace function public.get_independent_booking_slots(
 p_professional_profile_id uuid,
 p_independent_service_id uuid,
 p_date date
)
returns table(slot timestamptz)
language sql
stable
security invoker
set search_path = pg_catalog, public, auth, private
as $$
 select * from private.compute_independent_booking_slots(
   p_professional_profile_id,p_independent_service_id,p_date
 )
$$;
revoke all on function public.get_independent_booking_slots(uuid,uuid,date) from public, anon;
grant execute on function public.get_independent_booking_slots(uuid,uuid,date) to authenticated;

create or replace function private.create_independent_booking_slot_hold(
 p_professional_profile_id uuid,
 p_independent_service_id uuid,
 p_start timestamptz,
 p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
 v_customer uuid := (select auth.uid());
 v_provider_id uuid;
 v_duration integer;
 v_before integer;
 v_after integer;
 v_hold_id uuid;
 v_existing public.independent_appointment_slot_holds%rowtype;
begin
 if v_customer is null then raise exception 'authentication_required'; end if;
 if length(btrim(coalesce(p_idempotency_key,'')))<16 or length(p_idempotency_key)>128 then
   raise exception 'invalid_idempotency_key';
 end if;
 if not exists (
   select 1 from public.profiles p
   where p.id=v_customer and p.role='customer'
     and p.suspended_at is null and p.deleted_at is null
 ) then raise exception 'active_customer_account_required'; end if;

 perform pg_advisory_xact_lock(hashtextextended(p_professional_profile_id::text,0));

 select * into v_existing
 from public.independent_appointment_slot_holds
 where customer_id=v_customer and idempotency_key=p_idempotency_key;
 if found then
   if v_existing.status='held' and v_existing.expires_at>now() then return v_existing.id; end if;
   raise exception 'idempotency_key_already_used';
 end if;

 update public.independent_appointment_slot_holds
 set status='expired',updated_at=now()
 where professional_profile_id=p_professional_profile_id
   and status='held' and expires_at<=now();

 select p.provider_account_id,s.duration_minutes,s.buffer_before_minutes,s.buffer_after_minutes
 into v_provider_id,v_duration,v_before,v_after
 from public.professional_profiles p
 join public.provider_accounts a on a.id=p.provider_account_id and a.status='active'
 join public.independent_services s on s.professional_profile_id=p.id
   and s.provider_account_id=p.provider_account_id
 where p.id=p_professional_profile_id
   and p.publication_status='published'
   and s.id=p_independent_service_id and s.active and s.publication_status='published';
 if not found then raise exception 'professional_or_service_unavailable'; end if;

 if not exists (
   select 1 from private.compute_independent_booking_slots(
     p_professional_profile_id,p_independent_service_id,
     (p_start at time zone (select timezone from public.professional_profiles where id=p_professional_profile_id))::date
   ) s where s.slot=p_start
 ) then raise exception 'slot_unavailable'; end if;

 insert into public.independent_appointment_slot_holds(
   provider_account_id,professional_profile_id,independent_service_id,customer_id,
   starts_at,ends_at,buffer_before_snapshot,buffer_after_snapshot,
   duration_minutes_snapshot,expires_at,idempotency_key
 )
 values(
   v_provider_id,p_professional_profile_id,p_independent_service_id,v_customer,
   p_start,p_start+(v_duration*interval '1 minute'),v_before,v_after,
   v_duration,now()+interval '5 minutes',p_idempotency_key
 )
 returning id into v_hold_id;
 return v_hold_id;
exception
 when exclusion_violation then raise exception 'slot_unavailable';
end;
$$;
revoke all on function private.create_independent_booking_slot_hold(uuid,uuid,timestamptz,text) from public, anon;
grant execute on function private.create_independent_booking_slot_hold(uuid,uuid,timestamptz,text) to authenticated;

create or replace function public.hold_independent_booking_slot(
 p_professional_profile_id uuid,
 p_independent_service_id uuid,
 p_start timestamptz,
 p_idempotency_key text
)
returns uuid
language sql
security invoker
set search_path = pg_catalog, public, auth, private
as $$
 select private.create_independent_booking_slot_hold(
   p_professional_profile_id,p_independent_service_id,p_start,p_idempotency_key
 )
$$;
revoke all on function public.hold_independent_booking_slot(uuid,uuid,timestamptz,text) from public, anon;
grant execute on function public.hold_independent_booking_slot(uuid,uuid,timestamptz,text) to authenticated;

create or replace function private.confirm_independent_booking(
 p_hold_id uuid,
 p_notes text default null,
 p_provider_location_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
 v_customer uuid := (select auth.uid());
 v_hold public.independent_appointment_slot_holds%rowtype;
 v_service public.independent_services%rowtype;
 v_appointment_id uuid;
 v_price bigint;
begin
 if v_customer is null then raise exception 'authentication_required'; end if;
 if p_notes is not null and length(p_notes)>1000 then raise exception 'notes_too_long'; end if;

 select * into v_hold
 from public.independent_appointment_slot_holds
 where id=p_hold_id
 for update;
 if not found or v_hold.customer_id<>v_customer then raise exception 'slot_hold_not_found'; end if;

 perform pg_advisory_xact_lock(hashtextextended(v_hold.professional_profile_id::text,0));

 if v_hold.status='claimed' then
   select id into v_appointment_id
   from public.independent_appointments
   where customer_id=v_customer and idempotency_key=v_hold.idempotency_key;
   if v_appointment_id is not null then return v_appointment_id; end if;
 end if;
 if v_hold.status<>'held' or v_hold.expires_at<=now() then
   update public.independent_appointment_slot_holds set status='expired',updated_at=now()
   where id=v_hold.id and status='held';
   raise exception 'slot_hold_expired';
 end if;

 select * into v_service
 from public.independent_services
 where id=v_hold.independent_service_id
   and provider_account_id=v_hold.provider_account_id
   and professional_profile_id=v_hold.professional_profile_id
   and active and publication_status='published';
 if not found then raise exception 'service_unavailable'; end if;

 if not exists (
   select 1 from public.professional_profiles p
   join public.provider_accounts a on a.id=p.provider_account_id
   where p.id=v_hold.professional_profile_id
     and p.provider_account_id=v_hold.provider_account_id
     and p.publication_status='published'
     and a.status='active'
 ) then raise exception 'professional_unavailable'; end if;

 if p_provider_location_id is not null and not exists (
   select 1 from public.provider_locations l
   where l.id=p_provider_location_id
     and l.provider_account_id=v_hold.provider_account_id
     and l.active
     and l.location_type in ('independent_studio','meeting_point')
 ) then raise exception 'provider_location_unavailable'; end if;

 if exists (
   select 1 from public.independent_appointments a
   where a.professional_profile_id=v_hold.professional_profile_id
     and a.status in ('pending','confirmed','in_service')
     and tstzrange(a.busy_starts_at,a.busy_ends_at,'[)') &&
         tstzrange(v_hold.busy_starts_at,v_hold.busy_ends_at,'[)')
 ) then raise exception 'slot_unavailable'; end if;

 v_price:=coalesce(v_service.promotional_price_minor,v_service.price_minor);
 insert into public.independent_appointments(
   provider_account_id,professional_profile_id,independent_service_id,customer_id,
   provider_location_id,starts_at,ends_at,buffer_before_snapshot,buffer_after_snapshot,
   duration_minutes_snapshot,service_name_snapshot,price_minor,currency_code,
   status,idempotency_key,notes
 )
 values(
   v_hold.provider_account_id,v_hold.professional_profile_id,v_hold.independent_service_id,v_customer,
   p_provider_location_id,v_hold.starts_at,v_hold.ends_at,
   v_hold.buffer_before_snapshot,v_hold.buffer_after_snapshot,
   v_hold.duration_minutes_snapshot,v_service.name,v_price,v_service.currency_code,
   'pending',v_hold.idempotency_key,nullif(btrim(p_notes),'')
 )
 returning id into v_appointment_id;

 update public.independent_appointment_slot_holds
 set status='claimed',updated_at=now()
 where id=v_hold.id and status='held';

 insert into public.independent_appointment_events(
   independent_appointment_id,provider_account_id,professional_profile_id,
   actor_id,event_type,to_status,metadata
 )
 values(
   v_appointment_id,v_hold.provider_account_id,v_hold.professional_profile_id,
   v_customer,'booking.created','pending',
   jsonb_build_object('slot_hold_id',v_hold.id,'provider_location_id',p_provider_location_id)
 );
 return v_appointment_id;
exception
 when exclusion_violation then raise exception 'slot_unavailable';
end;
$$;
revoke all on function private.confirm_independent_booking(uuid,text,uuid) from public, anon;
grant execute on function private.confirm_independent_booking(uuid,text,uuid) to authenticated;

create or replace function public.confirm_independent_booking(
 p_hold_id uuid,
 p_notes text default null,
 p_provider_location_id uuid default null
)
returns uuid
language sql
security invoker
set search_path = pg_catalog, public, auth, private
as $$
 select private.confirm_independent_booking(p_hold_id,p_notes,p_provider_location_id)
$$;
revoke all on function public.confirm_independent_booking(uuid,text,uuid) from public, anon;
grant execute on function public.confirm_independent_booking(uuid,text,uuid) to authenticated;
