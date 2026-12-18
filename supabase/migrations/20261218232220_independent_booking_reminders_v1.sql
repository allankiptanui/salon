-- Idempotent reminder events for confirmed independent marketplace appointments.
-- The scheduler is intentionally not activated until the production notification schedule is approved.

create unique index if not exists independent_appointment_reminder_event_once_idx
on public.independent_appointment_events(independent_appointment_id,event_type)
where event_type in ('booking.reminder_24h','booking.reminder_2h');

create or replace function private.enqueue_independent_booking_notifications()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public,private,auth
as $$
declare
 v_appointment public.independent_appointments%rowtype;
 v_professional public.professional_profiles%rowtype;
 v_customer_name text;
 v_when text;
 v_service text;
 v_title text;
 v_body text;
 v_customer_message boolean:=false;
 v_provider_message boolean:=false;
 v_recipient record;
 v_channel text;
 v_email_enabled boolean;
 v_sms_enabled boolean;
 v_whatsapp_enabled boolean;
 v_phone_verified boolean;
begin
 if new.event_type not in (
  'booking.created','booking.accepted','booking.declined','booking.customer_cancelled',
  'booking.status_changed','booking.reminder_24h','booking.reminder_2h'
 ) then return new; end if;

 select * into v_appointment from public.independent_appointments where id=new.independent_appointment_id;
 if not found then return new; end if;

 if new.event_type='booking.customer_cancelled'
    or (new.event_type='booking.status_changed' and new.to_status='cancelled') then
  update public.independent_notification_delivery_jobs
  set status='suppressed',last_error='appointment_cancelled',locked_at=null,updated_at=now()
  where appointment_id=v_appointment.id
    and event_type in ('booking.reminder_24h','booking.reminder_2h')
    and status in ('queued','retry');
 end if;

 select * into v_professional from public.professional_profiles where id=v_appointment.professional_profile_id;
 select coalesce(p.full_name,'Customer') into v_customer_name from public.profiles p where p.id=v_appointment.customer_id;
 v_service:=coalesce(v_appointment.service_name_snapshot,'Your selected service');
 v_when:=to_char(v_appointment.starts_at at time zone coalesce(v_professional.timezone,'Africa/Nairobi'),'Dy DD Mon YYYY HH12:MI AM');

 if new.event_type='booking.created' then
  v_customer_message:=true;v_provider_message:=true;
 elsif new.event_type in ('booking.accepted','booking.declined') then
  v_customer_message:=true;
 elsif new.event_type='booking.customer_cancelled' then
  v_provider_message:=true;
 elsif new.event_type='booking.status_changed' and new.to_status in ('in_service','completed','cancelled') then
  v_customer_message:=true;
 elsif new.event_type in ('booking.reminder_24h','booking.reminder_2h') then
  v_customer_message:=true;
 end if;

 for v_recipient in
  select v_appointment.customer_id as user_id,'customer'::text as recipient_type where v_customer_message
  union
  select m.user_id,'provider'::text as recipient_type
  from public.provider_account_memberships m
  where v_provider_message and m.provider_account_id=v_appointment.provider_account_id
    and m.active is true and m.role in ('owner','admin')
 loop
  if v_recipient.recipient_type='customer' then
   v_title:=case new.event_type
    when 'booking.created' then 'Booking request received'
    when 'booking.accepted' then 'Your booking is confirmed'
    when 'booking.declined' then 'Booking request update'
    when 'booking.reminder_24h' then 'Your appointment is coming up tomorrow'
    when 'booking.reminder_2h' then 'Your appointment is coming up soon'
    when 'booking.status_changed' then case new.to_status when 'in_service' then 'Your service has started' when 'completed' then 'Your service is complete' else 'Your booking was cancelled' end
    else 'Booking update'
   end;
   v_body:=case new.event_type
    when 'booking.created' then format('Your request for %s with %s is recorded for %s. The professional will review the request and update its status.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.accepted' then format('%s has accepted your %s booking for %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.declined' then format('%s could not accept your %s request for %s. Please choose another available time.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.reminder_24h' then format('Reminder: your %s appointment with %s is scheduled for %s.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.reminder_2h' then format('Reminder: your %s appointment with %s is scheduled for %s. Please prepare to arrive on time.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.status_changed' then case new.to_status
      when 'in_service' then format('%s has started your %s appointment.',coalesce(v_professional.display_name,'Your professional'),v_service)
      when 'completed' then format('Your %s appointment with %s has been marked complete.',v_service,coalesce(v_professional.display_name,'your professional'))
      else format('Your %s booking with %s for %s was cancelled.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    end
    else 'There is an update to your independent booking.'
   end;
  else
   v_title:=case new.event_type when 'booking.created' then 'New booking request' else 'Customer cancelled a booking' end;
   v_body:=case new.event_type
    when 'booking.created' then format('%s requested %s for %s.',v_customer_name,v_service,v_when)
    else format('%s cancelled the %s booking scheduled for %s.',v_customer_name,v_service,v_when)
   end;
  end if;

  select coalesce(p.email_enabled,true),coalesce(p.sms_enabled,false),coalesce(p.whatsapp_enabled,false)
  into v_email_enabled,v_sms_enabled,v_whatsapp_enabled
  from public.independent_notification_preferences p where p.user_id=v_recipient.user_id;
  if not found then v_email_enabled:=true;v_sms_enabled:=false;v_whatsapp_enabled:=false; end if;

  select u.phone_confirmed_at is not null into v_phone_verified from auth.users u where u.id=v_recipient.user_id;
  v_sms_enabled:=v_sms_enabled and coalesce(v_phone_verified,false);
  v_whatsapp_enabled:=v_whatsapp_enabled and coalesce(v_phone_verified,false);

  foreach v_channel in array array['email','sms','whatsapp'] loop
   if (v_channel='email' and v_email_enabled)
      or (v_channel='sms' and v_sms_enabled)
      or (v_channel='whatsapp' and v_whatsapp_enabled) then
    insert into public.independent_notification_delivery_jobs(
     source_event_id,appointment_id,provider_account_id,recipient_user_id,recipient_type,event_type,channel,title,body
    ) values(
     new.id,v_appointment.id,v_appointment.provider_account_id,v_recipient.user_id,
     v_recipient.recipient_type,new.event_type,v_channel,v_title,v_body
    ) on conflict(source_event_id,recipient_user_id,channel) do nothing;
   end if;
  end loop;
 end loop;
 return new;
end;
$$;

create or replace function private.enqueue_independent_booking_reminders()
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare
 v_inserted integer:=0;
begin
 with candidates as (
  select a.id as appointment_id,a.provider_account_id,a.professional_profile_id,a.status,
   case when a.starts_at>=now()+interval '22 hours' and a.starts_at<=now()+interval '26 hours'
    then 'booking.reminder_24h' else 'booking.reminder_2h' end as reminder_event
  from public.independent_appointments a
  where a.status='confirmed'
   and (
    (a.starts_at>=now()+interval '22 hours' and a.starts_at<=now()+interval '26 hours')
    or (a.starts_at>=now()+interval '90 minutes' and a.starts_at<=now()+interval '150 minutes')
   )
 )
 insert into public.independent_appointment_events(
  independent_appointment_id,provider_account_id,professional_profile_id,
  actor_id,event_type,from_status,to_status,reason,metadata
 )
 select c.appointment_id,c.provider_account_id,c.professional_profile_id,
  null,c.reminder_event,c.status,c.status,null,
  jsonb_build_object('source','scheduled_reminder_worker','reminder_type',c.reminder_event)
 from candidates c
 on conflict do nothing;

 get diagnostics v_inserted=row_count;
 return v_inserted;
end;
$$;

revoke all on function private.enqueue_independent_booking_reminders() from public,anon,authenticated;
grant execute on function private.enqueue_independent_booking_reminders() to service_role;

comment on function private.enqueue_independent_booking_reminders() is
'Idempotently appends 24-hour and 2-hour reminder events for confirmed independent bookings. Intended for a 15-minute pg_cron job; schedule only after notification operations are approved.';
