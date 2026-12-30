-- Rollback-only acceptance for verified review eligibility, submission and reputation.
-- Applies the production review/reputation migration to a deterministic PostgreSQL fixture.

begin;
do $test$
declare
  v_customer uuid := '00000000-0000-0000-0000-000000000301';
  v_provider uuid := '00000000-0000-0000-0000-000000000302';
  v_account uuid := '10000000-0000-0000-0000-000000000301';
  v_profile uuid := '20000000-0000-0000-0000-000000000301';
  v_booking uuid := '30000000-0000-0000-0000-000000000301';
  v_provider_booking uuid := '30000000-0000-0000-0000-000000000302';
  v_review uuid;
  v_count bigint;
  v_row record;
begin
  insert into public.profiles(id,role) values(v_customer,'customer'),(v_provider,'customer');
  insert into public.provider_accounts(id) values(v_account);
  insert into public.professional_profiles(id,user_id,display_name,publication_status,discoverable)
  values(v_profile,v_provider,'Synthetic Review Professional','published',true);
  insert into public.provider_account_memberships(provider_account_id,user_id,active,role)
  values(v_account,v_provider,true,'owner');
  insert into public.independent_appointments(
    id,customer_id,provider_account_id,professional_profile_id,status,
    service_name_snapshot,service_ended_at
  ) values
    (v_booking,v_customer,v_account,v_profile,'completed','Synthetic service',now()),
    (v_provider_booking,v_provider,v_account,v_profile,'completed','Provider self-review',now());

  begin
    perform * from public.get_my_independent_review_eligibility();
    raise exception 'unauthenticated_review_eligibility_was_allowed';
  exception when sqlstate '28000' then null;
  end;

  perform set_config('request.jwt.claim.sub',v_customer::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated')::text,true);
  perform set_config('role','authenticated',true);

  select * into v_row from public.get_my_independent_review_eligibility()
  where appointment_id=v_booking;
  if not found or v_row.can_review is not true then
    raise exception 'completed_customer_booking_not_review_eligible';
  end if;

  v_review:=public.submit_independent_appointment_review(v_booking,5::smallint,'Verified transactional review');
  perform set_config('role','postgres',true);
  if not exists(
    select 1 from public.independent_appointment_reviews
    where id=v_review and appointment_id=v_booking and customer_id=v_customer
      and status='pending_review' and rating=5
  ) then raise exception 'verified_review_submission_failed'; end if;
  if not exists(
    select 1 from public.independent_appointment_review_events
    where review_id=v_review and event_type='review.submitted'
      and actor_id=v_customer and to_status='pending_review'
  ) then raise exception 'review_submission_event_missing'; end if;

  perform set_config('role','authenticated',true);
  begin
    perform public.submit_independent_appointment_review(v_booking,4::smallint,'Duplicate review');
    raise exception 'duplicate_review_was_accepted';
  exception when unique_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',v_provider::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_provider,'role','authenticated')::text,true);
  begin
    perform public.submit_independent_appointment_review(v_provider_booking,5::smallint,'Provider self review');
    raise exception 'provider_self_review_was_accepted';
  exception when insufficient_privilege then
    if sqlerrm <> 'provider_cannot_review_own_booking' then raise; end if;
  end;

  perform set_config('role','postgres',true);
  update public.independent_appointment_reviews set status='published' where id=v_review;
  select * into v_row from public.get_independent_professional_reputation(v_profile);
  if v_row.review_count <> 1 or jsonb_array_length(v_row.reviews) <> 1 then
    raise exception 'published_verified_reputation_not_returned';
  end if;

  if has_table_privilege('anon','public.independent_appointment_reviews','select')
     or has_table_privilege('authenticated','public.independent_appointment_reviews','select')
     or has_table_privilege('anon','public.independent_appointment_review_events','select')
     or has_table_privilege('authenticated','public.independent_appointment_review_events','select') then
    raise exception 'review_tables_must_not_be_directly_readable';
  end if;
  if has_function_privilege('anon','public.submit_independent_appointment_review(uuid,smallint,text)','execute') then
    raise exception 'anonymous_review_submission_must_be_denied';
  end if;
end
$test$;
rollback;
select 'PASS — review eligibility, verified submission, duplicate/self-review rejection, public reputation and private review ACL; all fixtures rolled back' as result;
