-- Structural and privilege acceptance checks; behavior is exercised in authenticated
-- integration tests because auth.uid()/private.is_platform_admin() require sessions.
do $$
begin
  if to_regprocedure('public.submit_professional_application(uuid)') is null then
    raise exception 'missing_professional_application_submission_rpc';
  end if;
  if to_regprocedure('public.review_professional_application(uuid,text,text)') is null then
    raise exception 'missing_professional_application_review_rpc';
  end if;
  if to_regprocedure('private.is_platform_admin()') is null then
    raise exception 'missing_platform_admin_authorization_helper';
  end if;
  if not exists (
    select 1 from pg_proc
    where oid='public.submit_professional_application(uuid)'::regprocedure
      and prosecdef
  ) then raise exception 'submission_rpc_must_be_security_definer'; end if;
  if not exists (
    select 1 from pg_proc
    where oid='public.review_professional_application(uuid,text,text)'::regprocedure
      and prosecdef
  ) then raise exception 'review_rpc_must_be_security_definer'; end if;
  if position(
    'p_decision is null' in lower(pg_get_functiondef(
      'public.review_professional_application(uuid,text,text)'::regprocedure
    ))
  ) = 0 then
    raise exception 'null_review_decision_must_be_rejected';
  end if;
  if has_function_privilege('anon','public.submit_professional_application(uuid)','EXECUTE') then
    raise exception 'anon_must_not_submit_professional_applications';
  end if;
  if not has_function_privilege('authenticated','public.submit_professional_application(uuid)','EXECUTE') then
    raise exception 'professional_submission_grant_missing';
  end if;
  if has_function_privilege('anon','public.review_professional_application(uuid,text,text)','EXECUTE') then
    raise exception 'anon_must_not_review_professional_applications';
  end if;
  if not has_function_privilege('authenticated','public.review_professional_application(uuid,text,text)','EXECUTE') then
    raise exception 'professional_review_rpc_grant_missing';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname='professional_profile_moderation_event' and not tgisinternal
  ) then raise exception 'existing_profile_moderation_audit_trigger_missing'; end if;
  if not exists (
    select 1 from pg_trigger
    where tgname='professional_application_events_no_update' and not tgisinternal
  ) then raise exception 'application_event_append_only_trigger_missing'; end if;
end;
$$;
