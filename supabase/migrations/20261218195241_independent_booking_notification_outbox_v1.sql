-- Independent marketplace transactional email outbox.
-- Only event-derived content is stored; recipient contact details are resolved at dispatch time.

create table public.independent_notification_delivery_jobs (
  id uuid primary key default gen_random_uuid(),
  source_event_id bigint not null references public.independent_appointment_events(id) on delete restrict,
  appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  recipient_user_id uuid not null references public.profiles(id) on delete restrict,
  recipient_type text not null check (recipient_type in ('customer','provider')),
  event_type text not null,
  channel text not null default 'email' check (channel in ('email','sms','whatsapp')),
  title text not null check (length(btrim(title)) between 1 and 160),
  body text not null check (length(body) between 1 and 5000),
  status text not null default 'queued' check (status in ('queued','processing','sent','delivered','retry','failed','suppressed')),
  attempts smallint not null default 0 check (attempts between 0 and 10),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  provider_reference text,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_event_id,recipient_user_id,channel)
);
create index independent_notification_jobs_claim_idx on public.independent_notification_delivery_jobs(status,next_attempt_at,created_at) where status in ('queued','retry');
create index independent_notification_jobs_recipient_idx on public.independent_notification_delivery_jobs(recipient_user_id,created_at desc);
create index independent_notification_jobs_appointment_idx on public.independent_notification_delivery_jobs(appointment_id,created_at);

alter table public.independent_notification_delivery_jobs enable row level security;
revoke all on public.independent_notification_delivery_jobs from anon,authenticated;
grant all on public.independent_notification_delivery_jobs to service_role;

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
create trigger independent_booking_notification_outbox after insert on public.independent_appointment_events
for each row execute function private.enqueue_independent_booking_notifications();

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
 select c.id,c.channel,p.email,p.phone,c.title,c.body,c.attempts
 from claimed c join public.profiles p on p.id=c.recipient_user_id;
end; $$;
revoke all on function public.claim_independent_notification_delivery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_independent_notification_delivery_jobs(integer) to service_role;
revoke all on function private.enqueue_independent_booking_notifications() from public,anon,authenticated;
comment on table public.independent_notification_delivery_jobs is 'Private email/SMS/WhatsApp outbox for independent appointment lifecycle events; recipients and contact details are resolved server-side.';
