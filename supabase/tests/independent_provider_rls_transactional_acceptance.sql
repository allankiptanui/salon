-- Transactional authenticated-role acceptance test for independent-provider RLS.
-- Run against a non-production copy or a controlled project with at least two active
-- customer profiles. Every inserted record is rolled back at the end.
-- This exercises Postgres authenticated-role/RLS behavior, not browser login.

begin;

do $test$
declare
  u1 uuid; u2 uuid; admin_actor uuid;
  a1 uuid; a2 uuid;
  p1 uuid; p2 uuid;
  s1 uuid; s2 uuid;
  r1 uuid; r2 uuid;
  e1 uuid; e2 uuid;
  t1 uuid; t2 uuid;
  affected bigint; queue_count integer; event_count integer;
begin
  select id into u1
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  select id into u2
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
    and id<>u1
  order by created_at,id limit 1;

  select id into admin_actor
  from public.profiles
  where role='admin' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  if u1 is null or u2 is null or admin_actor is null then
    raise exception 'two_active_customer_and_one_active_admin_test_actors_required';
  end if;

  -- Simulate PostgREST's authenticated database role and JWT subject.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',u1::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',u1,'role','authenticated')::text,true);

  a1:=public.create_independent_provider_account('ROLLBACK RLS TEST A');
  insert into public.professional_profiles(provider_account_id,user_id,display_name,created_by)
  values(a1,u1,'Rollback RLS Test A',u1) returning id into p1;
  insert into public.independent_services(provider_account_id,professional_profile_id,name,category,duration_minutes,price_minor,created_by)
  values(a1,p1,'Rollback RLS Service A','Hair',30,1000,u1) returning id into s1;
  insert into public.professional_availability_rules(provider_account_id,professional_profile_id,weekday,start_time,end_time)
  values(a1,p1,1,'09:00','10:00') returning id into r1;
  insert into public.professional_availability_exceptions(provider_account_id,professional_profile_id,exception_date,exception_type)
  values(a1,p1,current_date+10,'closed') returning id into e1;
  insert into public.professional_time_off(provider_account_id,professional_profile_id,starts_at,ends_at,created_by)
  values(a1,p1,now()+interval '10 days',now()+interval '10 days 1 hour',u1) returning id into t1;

  -- Owner can submit a draft profile; it enters the admin queue but is not public.
  update public.professional_profiles set publication_status='pending_review' where id=p1;
  select count(*) into queue_count from public.professional_moderation_queue
    where entity_type='professional_profile' and entity_id=p1 and status='pending_review';
  if queue_count<>1 then raise exception 'submitted_profile_missing_from_moderation_queue'; end if;

  -- Only a platform administrator can publish the submitted profile.
  perform set_config('request.jwt.claim.sub',admin_actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',admin_actor,'role','authenticated')::text,true);
  update public.professional_profiles
    set publication_status='published',discoverable=true
    where id=p1 and publication_status='pending_review';
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'admin_profile_approval_failed'; end if;
  select count(*) into event_count from public.professional_moderation_events
    where professional_profile_id=p1 and entity_type='professional_profile'
      and from_status='pending_review' and to_status='published' and actor_id=admin_actor;
  if event_count<>1 then raise exception 'profile_moderation_event_not_recorded'; end if;

  perform set_config('request.jwt.claim.sub',u2::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',u2,'role','authenticated')::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',u2,'role','authenticated')::text,true);

  a2:=public.create_independent_provider_account('ROLLBACK RLS TEST B');
  insert into public.professional_profiles(provider_account_id,user_id,display_name,created_by)
  values(a2,u2,'Rollback RLS Test B',u2) returning id into p2;
  insert into public.independent_services(provider_account_id,professional_profile_id,name,category,duration_minutes,price_minor,created_by)
  values(a2,p2,'Rollback RLS Service B','Hair',30,1000,u2) returning id into s2;
  insert into public.professional_availability_rules(provider_account_id,professional_profile_id,weekday,start_time,end_time)
  values(a2,p2,2,'09:00','10:00') returning id into r2;
  insert into public.professional_availability_exceptions(provider_account_id,professional_profile_id,exception_date,exception_type)
  values(a2,p2,current_date+11,'closed') returning id into e2;
  insert into public.professional_time_off(provider_account_id,professional_profile_id,starts_at,ends_at,created_by)
  values(a2,p2,now()+interval '11 days',now()+interval '11 days 1 hour',u2) returning id into t2;

  -- Account A cannot insert time off against Account B's profile/provider scope.
  -- The INSERT policy must correlate the profile's provider_account_id to the
  -- inserted row's provider_account_id, not a tautological self-comparison.
  perform set_config('request.jwt.claim.sub',u1::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',u1,'role','authenticated')::text,true);
  begin
    insert into public.professional_time_off(
      provider_account_id,professional_profile_id,starts_at,ends_at,created_by
    ) values(
      a2,p2,now()+interval '12 days',now()+interval '12 days 1 hour',u1
    );
    raise exception 'cross_account_time_off_insert_not_blocked';
  exception when insufficient_privilege then
    null;
  end;

  -- Account A cannot delete any Account B row; RLS returns zero affected rows.
  perform set_config('request.jwt.claim.sub',u1::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',u1,'role','authenticated')::text,true);

  delete from public.independent_services where id=s2;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'cross_account_service_delete_not_blocked'; end if;

  delete from public.professional_availability_rules where id=r2;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'cross_account_availability_rule_delete_not_blocked'; end if;

  delete from public.professional_availability_exceptions where id=e2;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'cross_account_exception_delete_not_blocked'; end if;

  delete from public.professional_time_off where id=t2;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'cross_account_time_off_delete_not_blocked'; end if;

  -- Account A can still manage its own records, including pending time off.
  delete from public.independent_services where id=s1;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'owner_service_delete_failed'; end if;

  delete from public.professional_availability_rules where id=r1;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'owner_availability_rule_delete_failed'; end if;

  delete from public.professional_availability_exceptions where id=e1;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'owner_exception_delete_failed'; end if;

  delete from public.professional_time_off where id=t1;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'owner_pending_time_off_delete_failed'; end if;
end
$test$;

rollback;
select 'PASS — owner operations allowed; cross-account deletes blocked; all test data rolled back' as result;
