-- Reliable appointment confirmation/cancellation email delivery.
-- This migration is committed for review and isolated testing only; it is not
-- applied to the production Supabase project by this workflow.
begin;

alter table public.notifications
  add column if not exists appointment_id uuid references public.appointments(id) on delete set null,
  add column if not exists event_key text,
  add column if not exists email_required boolean not null default false;

create unique index if not exists notifications_event_key_uq
  on public.notifications(event_key) where event_key is not null;

alter table public.notification_delivery_jobs
  add column if not exists required_delivery boolean not null default false;

-- Every explicitly required transactional email gets a durable queue row,
-- regardless of optional channel preferences. Marketing and optional channels
-- still require their recorded opt-ins.
create or replace function public.enqueue_notification_delivery_jobs()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
begin
  insert into public.notification_delivery_jobs(
    salon_id,notification_id,user_id,channel,status,attempts,next_attempt_at,
    event_class,idempotency_key,required_delivery
  )
  select new.salon_id,new.id,new.user_id,'email','queued',0,now(),
         new.event_class,new.id::text||':email',true
  from public.profiles profile
  where new.email_required
    and profile.id=new.user_id
    and nullif(trim(profile.email),'') is not null

  union all

  select new.salon_id,new.id,new.user_id,p.channel,'queued',0,now(),
         new.event_class,new.id::text||':'||p.channel,false
  from public.notification_channel_preferences p
  where p.salon_id=new.salon_id and p.user_id=new.user_id
    and p.channel <> 'email'
    and p.opted_out_at is null
    and case when new.event_class='marketing' then p.marketing_opt_in else p.transactional_opt_in end

  union all

  select new.salon_id,new.id,new.user_id,p.channel,'queued',0,now(),
         new.event_class,new.id::text||':email',false
  from public.notification_channel_preferences p
  where not new.email_required
    and p.salon_id=new.salon_id and p.user_id=new.user_id
    and p.channel='email'
    and p.opted_out_at is null
    and case when new.event_class='marketing' then p.marketing_opt_in else p.transactional_opt_in end

  on conflict (notification_id,channel) where notification_id is not null do nothing;
  return new;
end $$;

drop trigger if exists notifications_enqueue_external_delivery on public.notifications;
create trigger notifications_enqueue_external_delivery
after insert on public.notifications
for each row execute function public.enqueue_notification_delivery_jobs();

-- Claim required transactional emails without relying on optional preference
-- rows. Bounce/complaint suppression remains enforced by the dispatch route.
create or replace function public.claim_email_notification_delivery_jobs(p_limit integer default 25)
returns table(job_id uuid,notification_id uuid,user_id uuid,channel text,event_class text,title text,body text,email text,phone text)
language plpgsql
security definer
set search_path=public
as $function$
begin
  return query
  with candidates as (
    select j.id
    from public.notification_delivery_jobs j
    join public.notifications n on n.id=j.notification_id
    join public.profiles profile on profile.id=j.user_id
    left join public.notification_channel_preferences pref
      on pref.salon_id=j.salon_id and pref.user_id=j.user_id and pref.channel='email'
    where j.channel='email'
      and j.status in ('queued','failed')
      and j.attempts<j.max_attempts
      and j.next_attempt_at<=now()
      and (j.locked_at is null or j.locked_at<now()-interval '10 minutes')
      and nullif(trim(profile.email),'') is not null
      and (
        (j.required_delivery and j.event_class='transactional')
        or (
          not j.required_delivery
          and pref.opted_out_at is null
          and case when j.event_class='marketing' then pref.marketing_opt_in else pref.transactional_opt_in end
        )
      )
    order by j.next_attempt_at,j.created_at
    for update of j skip locked
    limit greatest(1,least(coalesce(p_limit,25),100))
  ), claimed as (
    update public.notification_delivery_jobs j
      set status='processing',attempts=j.attempts+1,locked_at=now(),updated_at=now()
    from candidates c where j.id=c.id
    returning j.*
  )
  select c.id,c.notification_id,c.user_id,c.channel,c.event_class,n.title,n.body,profile.email,profile.phone
  from claimed c
  join public.notifications n on n.id=c.notification_id
  join public.profiles profile on profile.id=c.user_id;
end;
$function$;
revoke all on function public.claim_email_notification_delivery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_email_notification_delivery_jobs(integer) to service_role;

-- Preserve the original role, branch, payment, timing and transition checks,
-- while attaching each appointment event to one durable notification key.
drop function if exists public.set_appointment_status_for_salon(uuid,uuid,uuid,text);
create or replace function public.set_appointment_status_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text,p_reason text
) returns void
language plpgsql
security definer
set search_path=public
as $function$
declare
  a public.appointments%rowtype;
  m_role text;
  is_customer boolean;
  v_service text;
  v_staff text;
  v_branch text;
  v_body text;
begin
  select role into m_role
    from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  select exists(
    select 1 from public.salon_customers
     where salon_id=p_salon and customer_id=p_actor and active
  ) into is_customer;
  if not exists(
    select 1 from public.profiles
     where id=p_actor and suspended_at is null and deleted_at is null
  ) then raise exception 'forbidden'; end if;

  select * into a from public.appointments
   where id=p_id and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;

  if is_customer and m_role is null then
    if a.customer_id<>p_actor or p_status<>'cancelled' then raise exception 'forbidden'; end if;
    if a.starts_at<now()+make_interval(hours=>public.setting_int_for_salon(p_salon,'cancel_hours',2)) then
      raise exception 'too_late_to_cancel';
    end if;
  elsif m_role='staff' then
    if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
  elsif m_role='manager' then
    if not exists(
      select 1 from public.salon_branch_assignments
       where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active
    ) then raise exception 'forbidden'; end if;
  elsif coalesce(m_role,'') not in ('owner','admin') then
    raise exception 'forbidden';
  end if;

  if not (
    (a.status='pending' and p_status in ('confirmed','cancelled'))
    or (a.status='confirmed' and p_status in ('completed','no_show','cancelled'))
  ) then raise exception 'invalid_transition'; end if;
  if p_status='confirmed' and a.payment_status='unpaid' then raise exception 'deposit_required'; end if;
  if p_status in ('completed','no_show') and a.starts_at>now() then raise exception 'too_early'; end if;
  if p_status='cancelled' and nullif(trim(coalesce(p_reason,'')),'') is not null and length(p_reason)>500 then
    raise exception 'reason_too_long';
  end if;
  if p_status='cancelled' and m_role='staff' and length(trim(coalesce(p_reason,'')))<8 then
    raise exception 'reason_required';
  end if;

  update public.appointments
     set status=p_status,
         cancellation_reason=case when p_status='cancelled' then nullif(trim(coalesce(p_reason,'')),'') else cancellation_reason end,
         updated_at=now()
   where id=p_id and salon_id=p_salon;

  select name into v_service from public.salon_services where id=a.service_id and salon_id=p_salon;
  select full_name into v_staff from public.profiles where id=a.staff_id;
  select name into v_branch from public.salon_branches where id=a.branch_id and salon_id=p_salon;

  if p_status='confirmed' then
    v_body := 'Your appointment for '||coalesce(v_service,'your selected service')
      ||' with '||coalesce(v_staff,'your stylist')
      ||' at '||coalesce(v_branch,'Lilland Salon')
      ||' on '||to_char(a.starts_at at time zone 'Africa/Nairobi','Dy, DD Mon YYYY "at" HH12:MI AM')
      ||' is confirmed.';
  elsif p_status='cancelled' then
    v_body := 'Your appointment for '||coalesce(v_service,'your selected service')
      ||' with '||coalesce(v_staff,'your stylist')
      ||' scheduled for '||to_char(a.starts_at at time zone 'Africa/Nairobi','Dy, DD Mon YYYY "at" HH12:MI AM')
      ||' has been cancelled.'
      ||case when nullif(trim(coalesce(p_reason,'')),'') is not null
          then ' Cancellation reason: '||trim(p_reason)
          else ' Please contact the salon if you need help.' end;
  else
    v_body := 'Your appointment status is now '||replace(p_status,'_',' ')||'.';
  end if;

  if a.customer_id is not null then
    insert into public.notifications(
      user_id,salon_id,title,body,appointment_id,event_key,email_required,event_class
    ) values (
      a.customer_id,p_salon,
      'Appointment '||replace(p_status,'_',' '),
      v_body,p_id,'appointment:'||p_id::text||':'||p_status,
      p_status in ('confirmed','cancelled'),'transactional'
    )
    on conflict(event_key) where event_key is not null do nothing;
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.'||p_status,'appointment',p_id::text,
    jsonb_build_object('from',a.status,'branch_id',a.branch_id,'reason',case when p_status='cancelled' then nullif(trim(coalesce(p_reason,'')),'') else null end));
end;
$function$;

-- Keep the four-argument PostgREST contract for normal status changes.
create or replace function public.set_appointment_status_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text
) returns void
language sql
security definer
set search_path=public
as $function$
  select public.set_appointment_status_for_salon(p_actor,p_salon,p_id,p_status,null);
$function$;

revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text,text) to service_role;

-- Keep the reason, status notification and workflow context in one transaction.
create or replace function public.set_appointment_status_with_reason_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text,p_reason text default null
) returns void
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_reason text := nullif(trim(coalesce(p_reason,'')),'');
  v_branch uuid;
  v_role text;
begin
  if p_status<>'cancelled' then raise exception 'invalid_status'; end if;
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if v_role='staff' and length(coalesce(v_reason,''))<8 then raise exception 'reason_required'; end if;
  if v_reason is not null and length(v_reason)>500 then raise exception 'reason_too_long'; end if;
  select branch_id into v_branch from public.appointments
   where id=p_id and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;

  perform public.set_appointment_status_for_salon(p_actor,p_salon,p_id,p_status,v_reason);

  update public.appointment_followups
     set reason=v_reason,updated_at=now()
   where salon_id=p_salon and appointment_id=p_id
     and status in ('open','awaiting_manager','awaiting_stylist');

  if v_reason is not null then
    insert into public.appointment_workflow_events(
      salon_id,appointment_id,actor_id,event_type,reason,metadata
    ) values (
      p_salon,p_id,p_actor,'cancellation_reason_recorded',v_reason,
      jsonb_build_object('source_role',coalesce(v_role,'customer'),'branch_id',v_branch)
    );
  end if;
end;
$function$;

revoke all on function public.set_appointment_status_with_reason_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.set_appointment_status_with_reason_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;
