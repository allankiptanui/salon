
alter table public.independent_appointments
 add column if not exists cancellation_reason text
 check (cancellation_reason is null or length(cancellation_reason)<=500);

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
 if (select auth.uid()) is null or not exists (
   select 1 from public.profiles p
   where p.id=(select auth.uid()) and p.role='customer'
     and p.suspended_at is null and p.deleted_at is null
 ) then
   raise exception 'active_customer_account_required';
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
   and s.active and s.publication_status='published';
 if not found then return; end if;
 if p_date < (now() at time zone v_timezone)::date then return; end if;

 return query
 with windows as (
   select (p_date+e.start_time) at time zone v_timezone as window_start,
          (p_date+e.end_time) at time zone v_timezone as window_end
   from public.professional_availability_exceptions e
   where e.professional_profile_id=p_professional_profile_id
     and e.exception_date=p_date and e.exception_type='custom_hours'
   union all
   select (p_date+r.start_time) at time zone v_timezone,
          (p_date+r.end_time) at time zone v_timezone
   from public.professional_availability_rules r
   where r.professional_profile_id=p_professional_profile_id
     and r.weekday=extract(dow from p_date)::integer and r.active
     and not exists (
       select 1 from public.professional_availability_exceptions e
       where e.professional_profile_id=p_professional_profile_id and e.exception_date=p_date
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
     where t.professional_profile_id=p_professional_profile_id and t.status='approved'
       and tstzrange(t.starts_at,t.ends_at,'[)') &&
           tstzrange(c.candidate_start-(v_before*interval '1 minute'),
                     c.candidate_end+(v_after*interval '1 minute'),'[)')
   )
   and not exists (
     select 1 from public.independent_appointments a
     where a.professional_profile_id=p_professional_profile_id
       and a.status in ('pending','confirmed','in_service')
       and tstzrange(a.busy_starts_at,a.busy_ends_at,'[)') &&
           tstzrange(c.candidate_start-(v_before*interval '1 minute'),
                     c.candidate_end+(v_after*interval '1 minute'),'[)')
   )
   and not exists (
     select 1 from public.independent_appointment_slot_holds h
     where h.professional_profile_id=p_professional_profile_id
       and h.status='held' and h.expires_at>now()
       and tstzrange(h.busy_starts_at,h.busy_ends_at,'[)') &&
           tstzrange(c.candidate_start-(v_before*interval '1 minute'),
                     c.candidate_end+(v_after*interval '1 minute'),'[)')
   )
 order by c.candidate_start;
end;
$$;
revoke all on function private.compute_independent_booking_slots(uuid,uuid,date) from public, anon;
grant execute on function private.compute_independent_booking_slots(uuid,uuid,date) to authenticated;

create or replace function private.respond_independent_booking(
 p_appointment_id uuid,
 p_decision text,
 p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
 v_actor uuid := (select auth.uid());
 v_appointment public.independent_appointments%rowtype;
 v_next_status text;
begin
 if v_actor is null or not exists (
   select 1 from public.profiles p
   where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
 ) then raise exception 'active_account_required'; end if;
 if p_decision not in ('accept','decline') then raise exception 'invalid_decision'; end if;
 if p_decision='decline' and length(btrim(coalesce(p_reason,'')))<5 then
   raise exception 'decline_reason_required';
 end if;
 if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

 select * into v_appointment
 from public.independent_appointments
 where id=p_appointment_id for update;
 if not found then raise exception 'appointment_not_found'; end if;
 if not private.provider_account_can_manage_professionals(v_appointment.provider_account_id) then
   raise exception 'forbidden';
 end if;
 if v_appointment.status<>'pending' then raise exception 'appointment_not_pending'; end if;

 v_next_status:=case when p_decision='accept' then 'confirmed' else 'cancelled' end;
 update public.independent_appointments
 set status=v_next_status,
     cancellation_reason=case when p_decision='decline' then btrim(p_reason) else null end,
     updated_at=now()
 where id=v_appointment.id;

 insert into public.independent_appointment_events(
   independent_appointment_id,provider_account_id,professional_profile_id,
   actor_id,event_type,from_status,to_status,reason
 )
 values(
   v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
   v_actor,case when p_decision='accept' then 'booking.accepted' else 'booking.declined' end,
   v_appointment.status,v_next_status,nullif(btrim(p_reason),'')
 );
end;
$$;
revoke all on function private.respond_independent_booking(uuid,text,text) from public, anon;
grant execute on function private.respond_independent_booking(uuid,text,text) to authenticated;

create or replace function public.respond_independent_booking(
 p_appointment_id uuid,
 p_decision text,
 p_reason text default null
)
returns void
language sql
security invoker
set search_path = pg_catalog, public, auth, private
as $$
 select private.respond_independent_booking(p_appointment_id,p_decision,p_reason)
$$;
revoke all on function public.respond_independent_booking(uuid,text,text) from public, anon;
grant execute on function public.respond_independent_booking(uuid,text,text) to authenticated;

create or replace function private.cancel_independent_booking(
 p_appointment_id uuid,
 p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
 v_actor uuid := (select auth.uid());
 v_appointment public.independent_appointments%rowtype;
begin
 if v_actor is null or not exists (
   select 1 from public.profiles p
   where p.id=v_actor and p.role='customer'
     and p.suspended_at is null and p.deleted_at is null
 ) then raise exception 'active_customer_account_required'; end if;
 if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

 select * into v_appointment
 from public.independent_appointments
 where id=p_appointment_id for update;
 if not found or v_appointment.customer_id<>v_actor then raise exception 'appointment_not_found'; end if;
 if v_appointment.status<>'pending' then
   raise exception 'customer_cancellation_after_provider_acceptance_requires_provider_policy';
 end if;

 update public.independent_appointments
 set status='cancelled',cancellation_reason=nullif(btrim(p_reason),'')
 where id=v_appointment.id;

 insert into public.independent_appointment_events(
   independent_appointment_id,provider_account_id,professional_profile_id,
   actor_id,event_type,from_status,to_status,reason
 )
 values(
   v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
   v_actor,'booking.customer_cancelled',v_appointment.status,'cancelled',nullif(btrim(p_reason),'')
 );
end;
$$;
revoke all on function private.cancel_independent_booking(uuid,text) from public, anon;
grant execute on function private.cancel_independent_booking(uuid,text) to authenticated;

create or replace function public.cancel_independent_booking(
 p_appointment_id uuid,
 p_reason text default null
)
returns void
language sql
security invoker
set search_path = pg_catalog, public, auth, private
as $$
 select private.cancel_independent_booking(p_appointment_id,p_reason)
$$;
revoke all on function public.cancel_independent_booking(uuid,text) from public, anon;
grant execute on function public.cancel_independent_booking(uuid,text) to authenticated;
