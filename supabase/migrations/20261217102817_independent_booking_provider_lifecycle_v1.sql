
alter table public.independent_appointments
 add column if not exists service_started_at timestamptz,
 add column if not exists service_ended_at timestamptz;

create or replace function private.advance_independent_booking(
 p_appointment_id uuid,
 p_next_status text,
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
begin
 if v_actor is null or not exists (
   select 1 from public.profiles p
   where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
 ) then raise exception 'active_account_required'; end if;
 if p_next_status not in ('in_service','completed','cancelled','no_show') then
   raise exception 'invalid_next_status';
 end if;
 if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

 select * into v_appointment
 from public.independent_appointments
 where id=p_appointment_id for update;
 if not found then raise exception 'appointment_not_found'; end if;
 if not private.provider_account_can_manage_professionals(v_appointment.provider_account_id) then
   raise exception 'forbidden';
 end if;
 if v_appointment.status=p_next_status then return; end if;

 if v_appointment.status='confirmed' and p_next_status='in_service' then
   if now()<v_appointment.starts_at then raise exception 'appointment_not_started'; end if;
 elsif v_appointment.status='in_service' and p_next_status='completed' then
   if v_appointment.service_started_at is null then raise exception 'service_start_missing'; end if;
 elsif v_appointment.status='confirmed' and p_next_status='no_show' then
   if now()<v_appointment.ends_at then raise exception 'appointment_window_not_finished'; end if;
 elsif v_appointment.status in ('pending','confirmed') and p_next_status='cancelled' then
   if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'cancellation_reason_required'; end if;
 else
   raise exception 'invalid_appointment_transition';
 end if;

 update public.independent_appointments
 set status=p_next_status,
     service_started_at=case when p_next_status='in_service' then coalesce(service_started_at,now()) else service_started_at end,
     service_ended_at=case when p_next_status='completed' then now() else service_ended_at end,
     cancellation_reason=case when p_next_status='cancelled' then btrim(p_reason) else cancellation_reason end,
     updated_at=now()
 where id=v_appointment.id;

 insert into public.independent_appointment_events(
   independent_appointment_id,provider_account_id,professional_profile_id,
   actor_id,event_type,from_status,to_status,reason
 )
 values(
   v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
   v_actor,'booking.status_changed',v_appointment.status,p_next_status,nullif(btrim(p_reason),'')
 );
end;
$$;
revoke all on function private.advance_independent_booking(uuid,text,text) from public, anon;
grant execute on function private.advance_independent_booking(uuid,text,text) to authenticated;

create or replace function public.advance_independent_booking(
 p_appointment_id uuid,
 p_next_status text,
 p_reason text default null
)
returns void
language sql
security invoker
set search_path = pg_catalog, public, auth, private
as $$
 select private.advance_independent_booking(p_appointment_id,p_next_status,p_reason)
$$;
revoke all on function public.advance_independent_booking(uuid,text,text) from public, anon;
grant execute on function public.advance_independent_booking(uuid,text,text) to authenticated;
