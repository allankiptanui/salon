-- Per-user independent marketplace notification channel preferences and verified-phone consent.
-- Email is enabled by default for transactional booking notices. SMS/WhatsApp require verified Supabase Auth phone and explicit consent.

create table public.independent_notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email_enabled boolean not null default true,
  sms_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  sms_consent_at timestamptz,
  whatsapp_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sms_enabled = (sms_consent_at is not null)),
  check (whatsapp_enabled = (whatsapp_consent_at is not null))
);
alter table public.independent_notification_preferences enable row level security;
revoke all on public.independent_notification_preferences from anon,authenticated;
grant all on public.independent_notification_preferences to service_role;

create or replace function public.get_my_independent_notification_preferences()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_user uuid:=auth.uid();
 v_email_enabled boolean:=true;
 v_sms_enabled boolean:=false;
 v_whatsapp_enabled boolean:=false;
 v_phone text;
 v_phone_verified boolean:=false;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_user and p.suspended_at is null and p.deleted_at is null) then raise exception 'active_profile_required'; end if;
 select u.phone,u.phone_confirmed_at is not null into v_phone,v_phone_verified from auth.users u where u.id=v_user;
 select coalesce(p.email_enabled,true),coalesce(p.sms_enabled,false),coalesce(p.whatsapp_enabled,false)
 into v_email_enabled,v_sms_enabled,v_whatsapp_enabled
 from public.independent_notification_preferences p where p.user_id=v_user;
 if not found then v_email_enabled:=true;v_sms_enabled:=false;v_whatsapp_enabled:=false; end if;
 return jsonb_build_object('email_enabled',v_email_enabled,'sms_enabled',v_sms_enabled,'whatsapp_enabled',v_whatsapp_enabled,
   'phone_verified',coalesce(v_phone_verified,false),'phone_masked',case when v_phone is null then null else '••••'||right(v_phone,4) end);
end; $$;

create or replace function public.save_my_independent_notification_preferences(p_email_enabled boolean,p_sms_enabled boolean,p_whatsapp_enabled boolean)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_phone text; v_phone_verified boolean:=false;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_user and p.suspended_at is null and p.deleted_at is null) then raise exception 'active_profile_required'; end if;
 select u.phone,u.phone_confirmed_at is not null into v_phone,v_phone_verified from auth.users u where u.id=v_user;
 if (coalesce(p_sms_enabled,false) or coalesce(p_whatsapp_enabled,false)) and (not coalesce(v_phone_verified,false) or v_phone is null) then
   raise exception 'verified_phone_required';
 end if;
 insert into public.independent_notification_preferences(user_id,email_enabled,sms_enabled,whatsapp_enabled,sms_consent_at,whatsapp_consent_at)
 values(v_user,coalesce(p_email_enabled,true),coalesce(p_sms_enabled,false),coalesce(p_whatsapp_enabled,false),
   case when coalesce(p_sms_enabled,false) then now() else null end,
   case when coalesce(p_whatsapp_enabled,false) then now() else null end)
 on conflict(user_id) do update set
   email_enabled=excluded.email_enabled,sms_enabled=excluded.sms_enabled,whatsapp_enabled=excluded.whatsapp_enabled,
   sms_consent_at=case when excluded.sms_enabled then coalesce(public.independent_notification_preferences.sms_consent_at,now()) else null end,
   whatsapp_consent_at=case when excluded.whatsapp_enabled then coalesce(public.independent_notification_preferences.whatsapp_consent_at,now()) else null end,
   updated_at=now();
 return public.get_my_independent_notification_preferences();
end; $$;

create or replace function private.enqueue_independent_booking_notifications()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,private,auth
as $$
declare
 v_appointment public.independent_appointments%rowtype;
 v_professional public.professional_profiles%rowtype;
 v_customer_name text; v_when text; v_service text; v_title text; v_body text;
 v_customer_message boolean:=false; v_provider_message boolean:=false;
 v_recipient record; v_channel text;
 v_email_enabled boolean; v_sms_enabled boolean; v_whatsapp_enabled boolean; v_phone_verified boolean;
begin
 if new.event_type not in ('booking.created','booking.accepted','booking.declined','booking.customer_cancelled','booking.status_changed') then return new; end if;
 select * into v_appointment from public.independent_appointments where id=new.independent_appointment_id;
 if not found then return new; end if;
 select * into v_professional from public.professional_profiles where id=v_appointment.professional_profile_id;
 select coalesce(p.full_name,'Customer') into v_customer_name from public.profiles p where p.id=v_appointment.customer_id;
 v_service:=coalesce(v_appointment.service_name_snapshot,'Your selected service');
 v_when:=to_char(v_appointment.starts_at at time zone coalesce(v_professional.timezone,'Africa/Nairobi'),'Dy DD Mon YYYY HH12:MI AM');

 if new.event_type='booking.created' then v_customer_message:=true;v_provider_message:=true;
 elsif new.event_type in ('booking.accepted','booking.declined') then v_customer_message:=true;
 elsif new.event_type='booking.customer_cancelled' then v_provider_message:=true;
 elsif new.event_type='booking.status_changed' and new.to_status in ('in_service','completed','cancelled') then v_customer_message:=true;
 end if;

 for v_recipient in
  select v_appointment.customer_id as user_id,'customer'::text as recipient_type where v_customer_message
  union
  select m.user_id,'provider'::text as recipient_type
  from public.provider_account_memberships m
  where v_provider_message and m.provider_account_id=v_appointment.provider_account_id and m.active is true and m.role in ('owner','admin')
 loop
  if v_recipient.recipient_type='customer' then
   v_title:=case new.event_type
    when 'booking.created' then 'Booking request received'
    when 'booking.accepted' then 'Your booking is confirmed'
    when 'booking.declined' then 'Booking request update'
    when 'booking.status_changed' then case new.to_status when 'in_service' then 'Your service has started' when 'completed' then 'Your service is complete' else 'Your booking was cancelled' end
    else 'Booking update' end;
   v_body:=case new.event_type
    when 'booking.created' then format('Your request for %s with %s is recorded for %s. The professional will review the request and update its status.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.accepted' then format('%s has accepted your %s booking for %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.declined' then format('%s could not accept your %s request for %s. Please choose another available time.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.status_changed' then case new.to_status
      when 'in_service' then format('%s has started your %s appointment.',coalesce(v_professional.display_name,'Your professional'),v_service)
      when 'completed' then format('Your %s appointment with %s has been marked complete.',v_service,coalesce(v_professional.display_name,'your professional'))
      else format('Your %s booking with %s for %s was cancelled.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    end
    else 'There is an update to your independent booking.' end;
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
   if (v_channel='email' and v_email_enabled) or (v_channel='sms' and v_sms_enabled) or (v_channel='whatsapp' and v_whatsapp_enabled) then
    insert into public.independent_notification_delivery_jobs(source_event_id,appointment_id,provider_account_id,recipient_user_id,recipient_type,event_type,channel,title,body)
    values(new.id,v_appointment.id,v_appointment.provider_account_id,v_recipient.user_id,v_recipient.recipient_type,new.event_type,v_channel,v_title,v_body)
    on conflict(source_event_id,recipient_user_id,channel) do nothing;
   end if;
  end loop;
 end loop;
 return new;
end; $$;

create or replace function public.claim_independent_notification_delivery_jobs(p_limit integer default 25)
returns table(job_id uuid,channel text,email text,phone text,title text,body text,attempts smallint)
language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required'; end if;
 return query
 with due as (
  select j.id from public.independent_notification_delivery_jobs j
  where j.status in ('queued','retry') and j.next_attempt_at<=now()
   and (j.locked_at is null or j.locked_at<now()-interval '10 minutes')
  order by j.next_attempt_at,j.created_at
  limit greatest(1,least(coalesce(p_limit,25),50)) for update skip locked
 ), claimed as (
  update public.independent_notification_delivery_jobs j
  set status='processing',attempts=j.attempts+1,locked_at=now(),updated_at=now()
  from due where j.id=due.id
  returning j.id,j.recipient_user_id,j.channel,j.title,j.body,j.attempts
 )
 select c.id,c.channel,p.email,case when u.phone_confirmed_at is not null then u.phone else null end,c.title,c.body,c.attempts
 from claimed c join public.profiles p on p.id=c.recipient_user_id left join auth.users u on u.id=c.recipient_user_id;
end; $$;

revoke all on function public.get_my_independent_notification_preferences() from public,anon;
revoke all on function public.save_my_independent_notification_preferences(boolean,boolean,boolean) from public,anon;
grant execute on function public.get_my_independent_notification_preferences() to authenticated;
grant execute on function public.save_my_independent_notification_preferences(boolean,boolean,boolean) to authenticated;
revoke all on function private.enqueue_independent_booking_notifications() from public,anon,authenticated;
revoke all on function public.claim_independent_notification_delivery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_independent_notification_delivery_jobs(integer) to service_role;
