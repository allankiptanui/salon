-- Structural acceptance for the professional signup Auth cleanup worker.
-- Run only after both queue and worker migrations are applied in an isolated/
-- explicitly approved database. This script does not claim or delete queue rows.

do $acceptance$
declare
  v_name text;
  v_oid oid;
  v_definition text;
  v_security_definer boolean;
  v_search_path_pinned boolean;
begin
  if to_regclass('public.professional_signup_auth_cleanup_queue') is null then
    raise exception 'professional_signup_auth_cleanup_queue_missing';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint c
    where c.conrelid = 'public.professional_signup_auth_cleanup_queue'::regclass
      and c.conname = 'professional_signup_auth_cleanup_queue_status_check'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%processing%'
  ) then
    raise exception 'cleanup_processing_state_missing';
  end if;

  foreach v_name in array array[
    'claim_professional_signup_auth_cleanup(integer)',
    'can_delete_professional_signup_auth_identity(uuid,uuid,uuid,text)',
    'finish_professional_signup_auth_cleanup(uuid,uuid,text,text)'
  ]
  loop
    v_oid := pg_catalog.to_regprocedure('public.' || v_name);
    if v_oid is null then
      raise exception 'cleanup_worker_rpc_missing:%', v_name;
    end if;

    select p.prosecdef,
           exists (
             select 1 from unnest(coalesce(p.proconfig, array[]::text[])) cfg
             where cfg = 'search_path=""'
           ),
           pg_catalog.pg_get_functiondef(p.oid)
      into v_security_definer, v_search_path_pinned, v_definition
    from pg_catalog.pg_proc p
    where p.oid = v_oid;

    if not v_security_definer or not v_search_path_pinned then
      raise exception 'cleanup_worker_rpc_security_contract_failed:%', v_name;
    end if;

    if not has_function_privilege('service_role', v_oid, 'EXECUTE')
       or has_function_privilege('anon', v_oid, 'EXECUTE')
       or has_function_privilege('authenticated', v_oid, 'EXECUTE') then
      raise exception 'cleanup_worker_rpc_grants_invalid:%', v_name;
    end if;

    if v_name like 'claim_%' and (v_definition not like '%SKIP LOCKED%'
       or v_definition not like '%attempt_count = q.attempt_count + 1%'
       or v_definition not like '%worker_lease_expired%') then
      raise exception 'cleanup_claim_not_concurrency_safe';
    end if;

    if v_name like 'can_delete_%'
       and (v_definition not like '%profile_has_business_references%'
         or v_definition not like '%auth_identity_has_business_references%'
         or v_definition not like '%safety_delay_not_elapsed%'
         or v_definition not like '%signup_consent_record_exists%'
         or v_definition not like '%professional_application_exists%'
         or v_definition not like '%professional_profile_exists%'
         or v_definition not like '%failure_stage_requires_manual_review%') then
      raise exception 'cleanup_preflight_guard_missing';
    end if;

    if v_name like 'finish_%'
       and (v_definition not like '%attempt_count%'
         or v_definition not like '%abandoned%'
         or v_definition not like '%make_interval%') then
      raise exception 'cleanup_retry_policy_missing';
    end if;
  end loop;
end;
$acceptance$;
