-- Correct the event foreign-key field name used by the outbox trigger.
-- independent_appointment_events uses independent_appointment_id (not appointment_id).

create or replace function private.enqueue_independent_booking_notifications()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare
 v_appointment public.independent_appointments%rowtype;
 v_professional public.professional_profiles%rowtype;
 v_customer_name text; v_when text; v_service text; v_title text; v_body text;
 v_customer_message boolean:=false; v_provider_message boolean:=false;
begin
 if new.event_type not in ('booking.created','booking.accepted','booking.declined','booking.customer_cancelled','booking.status_changed') then return new; end if;
 select * into v_appointment from public.independent_appointments where id=new.independent_appointment_id;
 if not found then return new; end if;
 select * into v_professional from public.professional_profiles where id=v_appointment.professional_profile_id;
 select coalesce(p.full_name,'Customer') into v_customer_name from public.profiles p where p.id=v_appointment.customer_id;
 v_service:=coalesce(v_appointment.service_name_snapshot,'Your selected service');
 v_when:=to_char(v_appointment.starts_at at time zone coalesce(v_professional.timezone,'Africa/Nairobi'),'Dy DD Mon YYYY HH12:MI AM');
 if new.event_type='booking.created' then
  v_customer_message:=true;v_provider_message:=true;v_title:='Booking request received';
  v_body:=format('Your request for %s with %s is recorded for %s. The professional will review the request and update its status.',v_service,coalesce(v_professional.display_name,'your professional'),v_when);
 elsif new.event_type='booking.accepted' then
  v_customer_message:=true;v_title:='Your booking is confirmed';
  v_body:=format('%s has accepted your %s booking for %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when);
 elsif new.event_type='booking.declined' then
  v_customer_message:=true;v_title:='Booking request update';
  v_body:=format('%s could not accept your %s request for %s. Please choose another available time.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when);
 elsif new.event_type='booking.customer_cancelled' then
  v_provider_message:=true;v_title:='Customer cancelled a booking';
  v_body:=format('%s cancelled the %s booking scheduled for %s.',v_customer_name,v_service,v_when);
 elsif new.event_type='booking.status_changed' and new.to_status in ('in_service','completed','cancelled') then
  v_customer_message:=true;
  v_title:=case new.to_status when 'in_service' then 'Your service has started' when 'completed' then 'Your service is complete' else 'Your booking was cancelled' end;
  v_body:=case new.to_status
   when 'in_service' then format('%s has started your %s appointment.',coalesce(v_professional.display_name,'Your professional'),v_service)
   when 'completed' then format('Your %s appointment with %s has been marked complete.',v_service,coalesce(v_professional.display_name,'your professional'))
   else format('Your %s booking with %s for %s was cancelled.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
  end;
 end if;
 if v_customer_message then
  insert into public.independent_notification_delivery_jobs(source_event_id,appointment_id,provider_account_id,recipient_user_id,recipient_type,event_type,channel,title,body)
  values(new.id,v_appointment.id,v_appointment.provider_account_id,v_appointment.customer_id,'customer',new.event_type,'email',v_title,v_body)
  on conflict(source_event_id,recipient_user_id,channel) do nothing;
 end if;
 if v_provider_message then
  v_title:=case new.event_type when 'booking.created' then 'New booking request' else 'Booking cancelled by customer' end;
  v_body:=case new.event_type
   when 'booking.created' then format('%s requested %s for %s.',v_customer_name,v_service,v_when)
   else format('%s cancelled the %s booking scheduled for %s.',v_customer_name,v_service,v_when)
  end;
  insert into public.independent_notification_delivery_jobs(source_event_id,appointment_id,provider_account_id,recipient_user_id,recipient_type,event_type,channel,title,body)
  select new.id,v_appointment.id,v_appointment.provider_account_id,m.user_id,'provider',new.event_type,'email',v_title,v_body
  from public.provider_account_memberships m
  where m.provider_account_id=v_appointment.provider_account_id and m.active is true and m.role in ('owner','admin')
  on conflict(source_event_id,recipient_user_id,channel) do nothing;
 end if;
 return new;
end; $$;
