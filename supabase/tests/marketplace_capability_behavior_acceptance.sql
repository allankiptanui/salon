-- Real-role acceptance for moderation RPCs, RLS and publication/verification triggers.
begin;
do $$ begin
 if has_function_privilege('anon','public.review_professional_application(uuid,text,text)','EXECUTE')
 or has_function_privilege('service_role','public.review_professional_application(uuid,text,text)','EXECUTE')
 or not has_function_privilege('authenticated','public.review_professional_application(uuid,text,text)','EXECUTE')
 or has_function_privilege('service_role','public.moderate_independent_appointment_review(uuid,text,text)','EXECUTE')
 or not has_function_privilege('authenticated','public.moderate_independent_appointment_review(uuid,text,text)','EXECUTE')
 or has_function_privilege('anon','public.get_independent_review_moderation_queue(integer)','EXECUTE')
 or has_function_privilege('service_role','public.get_independent_review_moderation_queue(integer)','EXECUTE')
 or not has_function_privilege('authenticated','public.get_independent_review_moderation_queue(integer)','EXECUTE')
 or has_function_privilege('anon','private.moderate_independent_appointment_review(uuid,text,text)','EXECUTE')
 or has_function_privilege('service_role','private.moderate_independent_appointment_review(uuid,text,text)','EXECUTE')
 or not has_function_privilege('authenticated','private.moderate_independent_appointment_review(uuid,text,text)','EXECUTE')
 then raise exception 'moderation_rpc_acl_invalid'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$ begin
 begin
  perform public.platform_owner_grant_capability('00000000-0000-0000-0000-000000000001','marketplace_moderator','ordinary admin escalation attempt');
  raise exception 'ordinary_admin_grant_succeeded';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal1"}',true);
do $$ begin
 begin
  perform public.platform_owner_grant_capability('00000000-0000-0000-0000-000000000002','marketplace_moderator','owner without mfa grant attempt');
  raise exception 'owner_without_mfa_grant_succeeded';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal2"}',true);
select public.platform_owner_grant_capability('00000000-0000-0000-0000-000000000002','marketplace_moderator','grant moderator for database acceptance');
select public.platform_owner_grant_capability('00000000-0000-0000-0000-000000000005','marketplace_moderator','grant for suspended identity acceptance');
select public.platform_owner_grant_capability('00000000-0000-0000-0000-000000000006','marketplace_moderator','grant for deleted identity acceptance');

-- Salon admin role alone does not grant moderation RPC or moderation RLS access.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$ declare n integer; r integer; begin
 begin perform public.review_professional_application('50000000-0000-0000-0000-000000000001','approve',null); raise exception 'admin_application_review_succeeded'; exception when insufficient_privilege then null; end;
 begin perform public.moderate_independent_appointment_review('60000000-0000-0000-0000-000000000001','publish',null); raise exception 'admin_review_moderation_succeeded'; exception when insufficient_privilege then null; end;
 begin perform count(*) from public.get_independent_review_moderation_queue(50); raise exception 'admin_queue_read_succeeded'; exception when insufficient_privilege then null; end;
 select count(*) into n from public.professional_moderation_events; if n<>0 then raise exception 'admin_event_rls_leak'; end if;
 select count(*) into n from public.professional_profiles; if n<>0 then raise exception 'admin_profile_rls_leak'; end if;
 select count(*) into n from public.professional_portfolio_items; if n<>0 then raise exception 'admin_portfolio_rls_leak'; end if;
 select count(*) into n from public.professional_verifications; if n<>0 then raise exception 'admin_verification_rls_leak'; end if;
 update public.professional_profiles set publication_status='published' where id='20000000-0000-0000-0000-000000000002';
 get diagnostics r=row_count; if r<>0 then raise exception 'admin_profile_update_not_filtered'; end if;
 update public.professional_portfolio_items set moderation_status='approved' where id='30000000-0000-0000-0000-000000000001';
 get diagnostics r=row_count; if r<>0 then raise exception 'admin_portfolio_update_not_filtered'; end if;
 update public.professional_verifications set status='verified' where id='40000000-0000-0000-0000-000000000001';
 get diagnostics r=row_count; if r<>0 then raise exception 'admin_verification_update_not_filtered'; end if;
end $$;
reset role;

set local role anon;
do $$ begin
 begin perform public.review_professional_application('50000000-0000-0000-0000-000000000001','approve',null); raise exception 'anon_rpc_succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- AAL1 moderator cannot execute moderation RPCs.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","aal":"aal1"}',true);
do $$ begin
 begin perform public.moderate_independent_appointment_review('60000000-0000-0000-0000-000000000001','publish',null); raise exception 'aal1_moderation_succeeded'; exception when insufficient_privilege then null; end;
end $$;

-- AAL2 moderator: queue read, application review RPC, review moderation RPC,
-- and direct profile/portfolio/verification moderation transitions.
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
do $moderator$ declare n integer; result jsonb; begin
 select count(*) into n from public.get_independent_review_moderation_queue(50);
 if n<>2 then raise exception 'moderator_queue_count_wrong'; end if;
 result:=public.review_professional_application('50000000-0000-0000-0000-000000000001','approve',null);
 if result->>'application_status'<>'approved' or result->>'publication_status'<>'published' then raise exception 'application_review_rpc_failed'; end if;
 perform public.moderate_independent_appointment_review('60000000-0000-0000-0000-000000000001','publish','approved in acceptance');
 if not exists(select 1 from public.professional_profiles where id='20000000-0000-0000-0000-000000000001' and publication_status='published' and discoverable and reviewed_by='00000000-0000-0000-0000-000000000002') then raise exception 'application_publication_trigger_failed'; end if;
 select count(*) into n from public.professional_moderation_events; if n<>1 then raise exception 'moderator_event_rls_denied'; end if;
 update public.professional_profiles set publication_status='published' where id='20000000-0000-0000-0000-000000000002';
 if not exists(select 1 from public.professional_profiles where id='20000000-0000-0000-0000-000000000002' and discoverable and reviewed_by='00000000-0000-0000-0000-000000000002') then raise exception 'direct_profile_trigger_failed'; end if;
 update public.professional_portfolio_items set moderation_status='approved' where id='30000000-0000-0000-0000-000000000001';
 if not exists(select 1 from public.professional_portfolio_items where id='30000000-0000-0000-0000-000000000001' and moderation_status='approved' and visibility='public' and reviewed_by='00000000-0000-0000-0000-000000000002') then raise exception 'portfolio_trigger_failed'; end if;
end $moderator$;
reset role;
do $audit$ begin
 if not exists(select 1 from public.independent_appointment_review_events
   where review_id='60000000-0000-0000-0000-000000000001'
     and actor_id='00000000-0000-0000-0000-000000000002' and to_status='published')
 then raise exception 'review_event_missing'; end if;
 if not exists(select 1 from public.professional_application_events
   where application_id='50000000-0000-0000-0000-000000000001'
     and actor_user_id='00000000-0000-0000-0000-000000000002' and to_status='approved')
 then raise exception 'application_event_missing'; end if;
end $audit$;

-- Owner capability grant/revoke must write through the production platform audit function.
do $platform_audit$ declare v_count integer; begin
 select count(*) into v_count
 from private.platform_security_audit_events
 where actor_user_id='00000000-0000-0000-0000-000000000003'
   and event_type='capability.granted'
   and target_user_id in (
     '00000000-0000-0000-0000-000000000002',
     '00000000-0000-0000-0000-000000000005',
     '00000000-0000-0000-0000-000000000006'
   );
 if v_count <> 3 then
   raise exception 'platform_capability_grant_audit_count_wrong: %', v_count;
 end if;
end $platform_audit$;

-- Provider can submit verification with a document but cannot self-verify.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004","aal":"aal1"}',true);
do $provider_submission$ declare v_rows integer; v_status text; begin
 update public.professional_verifications
 set status='submitted'
 where id='40000000-0000-0000-0000-000000000001';
 get diagnostics v_rows = row_count;
 if v_rows <> 1 then
   raise exception 'provider_verification_submission_row_count_wrong: %', v_rows;
 end if;
 select status into v_status
 from public.professional_verifications
 where id='40000000-0000-0000-0000-000000000001';
 if v_status is distinct from 'submitted' then
   raise exception 'provider_verification_submission_status_wrong: %', v_status;
 end if;
 begin
   update public.professional_verifications
   set status='verified'
   where id='40000000-0000-0000-0000-000000000001';
   raise exception 'provider_self_verified';
 exception when insufficient_privilege then
   null;
 end;
 select status into v_status
 from public.professional_verifications
 where id='40000000-0000-0000-0000-000000000001';
 if v_status is distinct from 'submitted' then
   raise exception 'provider_self_verification_changed_status: %', v_status;
 end if;
end $provider_submission$;
reset role;

-- Moderator advances verification and the trigger stamps reviewer identity.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
update public.professional_verifications set status='under_review' where id='40000000-0000-0000-0000-000000000001';
update public.professional_verifications set status='verified',expires_at=now()+interval '30 days' where id='40000000-0000-0000-0000-000000000001';
do $$ begin
 if not exists(select 1 from public.professional_verifications where id='40000000-0000-0000-0000-000000000001' and status='verified' and reviewed_by='00000000-0000-0000-0000-000000000002' and reviewed_at is not null) then raise exception 'verification_trigger_failed'; end if;
end $$;
reset role;

-- service_role bypasses RLS but direct table writes still cannot impersonate a moderator.
set local role service_role;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
do $$ begin
 begin update public.professional_profiles set publication_status='rejected', rejection_reason='unauthorized service-role transition' where id='20000000-0000-0000-0000-000000000002'; raise exception 'service_profile_write_succeeded'; exception when insufficient_privilege then null; end;
 begin update public.professional_portfolio_items set moderation_status='approved' where id='30000000-0000-0000-0000-000000000001'; raise exception 'service_portfolio_write_succeeded'; exception when insufficient_privilege then null; end;
 begin update public.professional_verifications set status='expired' where id='40000000-0000-0000-0000-000000000001'; raise exception 'service_verification_write_succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Revoke and immediately re-test actual RPC and RLS boundaries.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal2"}',true);
select public.platform_owner_revoke_capability('00000000-0000-0000-0000-000000000002','marketplace_moderator','revoke moderator for negative acceptance');
do $platform_revoke_audit$ begin
 if not exists(
   select 1 from public.platform_owner_list_security_audit_events(200)
   where actor_user_id='00000000-0000-0000-0000-000000000003'
     and target_user_id='00000000-0000-0000-0000-000000000002'
     and event_type='capability.revoked'
     and reason='revoke moderator for negative acceptance'
 ) then
   raise exception 'platform_capability_revoke_audit_missing';
 end if;
end $platform_revoke_audit$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
do $$ declare n integer; r integer; begin
 if private.has_platform_capability('marketplace_moderator') then raise exception 'revoked_capability_still_active'; end if;
 begin perform public.review_professional_application('50000000-0000-0000-0000-000000000001','approve',null); raise exception 'revoked_application_rpc_succeeded'; exception when insufficient_privilege then null; end;
 begin perform public.moderate_independent_appointment_review('60000000-0000-0000-0000-000000000002','hide',null); raise exception 'revoked_review_rpc_succeeded'; exception when insufficient_privilege then null; end;
 select count(*) into n from public.professional_moderation_events; if n<>0 then raise exception 'revoked_moderator_rls_read_allowed'; end if;
 update public.professional_profiles set publication_status='published' where id='20000000-0000-0000-0000-000000000002';
 get diagnostics r=row_count; if r<>0 then raise exception 'revoked_moderator_rls_update_allowed'; end if;
end $$;
reset role;

update public.profiles set suspended_at=now() where id='00000000-0000-0000-0000-000000000005';
update public.profiles set deleted_at=now() where id='00000000-0000-0000-0000-000000000006';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005","aal":"aal2"}',true);
do $$ begin if private.has_platform_capability('marketplace_moderator') then raise exception 'suspended_actor_authorized'; end if; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006","aal":"aal2"}',true);
do $$ begin if private.has_platform_capability('marketplace_moderator') then raise exception 'deleted_actor_authorized'; end if; end $$;

-- Platform-owner capability remains MFA-bound.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal1"}',true);
do $$ begin if private.has_platform_capability('marketplace_moderator') then raise exception 'owner_without_mfa_authorized'; end if; end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal2"}',true);
do $$ begin if not private.has_platform_capability('marketplace_moderator') then raise exception 'owner_with_mfa_denied'; end if; end $$;
reset role;
rollback;
