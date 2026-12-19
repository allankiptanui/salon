-- Notify the provider when a customer directly moves a pending booking.
create or replace function private.enqueue_independent_booking_notifications()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private, auth
as $function$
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
  'booking.status_changed','booking.reminder_24h','booking.reminder_2h',
  'booking.customer_rescheduled','booking.reschedule_requested','booking.reschedule_accepted',
  'booking.reschedule_declined','booking.provider_rescheduled'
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
 v_when:=to_char(coalesce(nullif(new.metadata->>'proposed_starts_at','')::timestamptz,v_appointment.starts_at) at time zone coalesce(v_professional.timezone,'Africa/Nairobi'),'Dy DD Mon YYYY HH12:MI AM');
 if new.event_type='booking.created' then v_customer_message:=true;v_provider_message:=true;
 elsif new.event_type in ('booking.accepted','booking.declined','booking.reschedule_accepted','booking.reschedule_declined','booking.provider_rescheduled','booking.customer_rescheduled') then v_customer_message:=true;
 elsif new.event_type in ('booking.customer_cancelled','booking.reschedule_requested','booking.customer_rescheduled') then v_provider_message:=true;
 elsif new.event_type='booking.status_changed' and new.to_status in ('in_service','completed','cancelled') then v_customer_message:=true;
 elsif new.event_type in ('booking.reminder_24h','booking.reminder_2h') then v_customer_message:=true;
 end if;
 for v_recipient in
  select v_appointment.customer_id as user_id,'customer'::text as recipient_type where v_customer_message
  union
  select m.user_id,'provider'::text as recipient_type from public.provider_account_memberships m
  where v_provider_message and m.provider_account_id=v_appointment.provider_account_id
    and m.active is true and m.role in ('owner','admin','manager')
 loop
  if v_recipient.recipient_type='customer' then
   v_title:=case new.event_type
    when 'booking.created' then 'Booking request received'
    when 'booking.accepted' then 'Your booking is confirmed'
    when 'booking.declined' then 'Booking request update'
    when 'booking.customer_rescheduled' then 'Your booking time was changed'
    when 'booking.reschedule_accepted' then 'Your new appointment time is confirmed'
    when 'booking.reschedule_declined' then 'Your new appointment time was not accepted'
    when 'booking.provider_rescheduled' then 'Your professional changed the appointment time'
    when 'booking.reminder_24h' then 'Your appointment is coming up tomorrow'
    when 'booking.reminder_2h' then 'Your appointment is coming up soon'
    when 'booking.status_changed' then case new.to_status
      when 'in_service' then 'Your service has started'
      when 'completed' then 'Your service is complete'
      else 'Your booking was cancelled' end
    else 'Booking update' end;
   v_body:=case new.event_type
    when 'booking.created' then format('Your request for %s with %s is recorded for %s. The professional will review the request and update its status.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.accepted' then format('%s has accepted your %s booking for %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.declined' then format('%s could not accept your %s request for %s. Please choose another available time.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.customer_rescheduled' then format('Your %s booking has been moved to %s.',v_service,v_when)
    when 'booking.reschedule_accepted' then format('%s accepted your requested %s appointment time: %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.reschedule_declined' then format('%s could not accept your requested %s appointment time. Your original booking remains scheduled.',coalesce(v_professional.display_name,'Your professional'),v_service)
    when 'booking.provider_rescheduled' then format('%s changed your %s appointment to %s. Please review the updated time in your bookings.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.reminder_24h' then format('Reminder: your %s appointment with %s is scheduled for %s.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.reminder_2h' then format('Reminder: your %s appointment with %s is scheduled for %s. Please prepare to arrive on time.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.status_changed' then case new.to_status
      when 'in_service' then format('%s has started your %s appointment.',coalesce(v_professional.display_name,'Your professional'),v_service)
      when 'completed' then format('Your %s appointment with %s has been marked complete.',v_service,coalesce(v_professional.display_name,'your professional'))
      else format('Your %s booking with %s for %s was cancelled.',v_service,coalesce(v_professional.display_name,'your professional'),v_when) end
    else 'There is an update to your independent booking.' end;
  else
   v_title:=case new.event_type when 'booking.created' then 'New booking request' when 'booking.reschedule_requested' then 'Customer requested a new appointment time' when 'booking.customer_rescheduled' then 'Customer changed a pending appointment time' else 'Customer cancelled a booking' end;
   v_body:=case new.event_type
    when 'booking.created' then format('%s requested %s for %s.',v_customer_name,v_service,v_when)
    when 'booking.reschedule_requested' then format('%s requested to move %s to %s. Review the request in provider bookings.',v_customer_name,v_service,v_when)
    when 'booking.customer_rescheduled' then format('%s moved the pending %s booking to %s.',v_customer_name,v_service,v_when)
    else format('%s cancelled the %s booking scheduled for %s.',v_customer_name,v_service,v_when) end;
  end if;
  select coalesce(p.email_enabled,true),coalesce(p.sms_enabled,false),coalesce(p.whatsapp_enabled,false)
  into v_email_enabled,v_sms_enabled,v_whatsapp_enabled
  from public.independent_notification_preferences p where p.user_id=v_recipient.user_id;
  if not found then v_email_enabled:=true;v_sms_enabled:=false;v_whatsapp_enabled:=false; end if;
  select u.phone_confirmed_at is not null into v_phone_verified from auth.users u where u.id=v_recipient.user_id;
  v_sms_enabled:=v_sms_enabled and coalesce(v_phone_verified,false);
  v_whatsapp_enabled:=v_whatsapp_enabled and coalesce(v_phone_verified,false);
  foreach v_channel in array array['email','sms','whatsapp'] loop
   if (v_channel='email' and v_email_enabled) or (v_channel='sms' and v_sms_enabled) or (v_channel='whatsapp' and v_whatsapp_enabled) then
    insert into public.independent_notification_delivery_jobs(
      source_event_id,appointment_id,provider_account_id,recipient_user_id,recipient_type,event_type,channel,title,body
    ) values (
      new.id,v_appointment.id,v_appointment.provider_account_id,v_recipient.user_id,
      v_recipient.recipient_type,new.event_type,v_channel,v_title,v_body
    ) on conflict(source_event_id,recipient_user_id,channel) do nothing;
   end if;
  end loop;
 end loop;
 return new;
end;
$function$;
