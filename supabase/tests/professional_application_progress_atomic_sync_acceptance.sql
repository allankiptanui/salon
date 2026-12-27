-- Structural acceptance checks for the atomic professional progress synchronizer.
-- Run only against an isolated test database or after separately approved migration application.
do $$
declare
  v_function oid;
  v_definition text;
  v_config text[];
begin
  select p.oid, pg_get_functiondef(p.oid), p.proconfig
    into v_function, v_definition, v_config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'sync_professional_application_progress'
    and pg_get_function_identity_arguments(p.oid) = 'p_provider_account_id uuid';

  if v_function is null then
    raise exception 'atomic_professional_progress_function_missing';
  end if;

  if not (select prosecdef from pg_proc where oid = v_function) then
    raise exception 'atomic_professional_progress_must_be_security_definer';
  end if;

  if not coalesce(v_config @> array['search_path=""'], false) then
    raise exception 'atomic_professional_progress_search_path_not_pinned';
  end if;

  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'authenticated_execute_grant_missing';
  end if;

  if has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'anonymous_execute_must_be_revoked';
  end if;

  if position('auth.uid()' in v_definition) = 0
     or position('for share of actor, membership, account' in lower(v_definition)) = 0
     or position('for update' in lower(v_definition)) = 0
     or position('professional_application_events' in v_definition) = 0
     or position('professional_application_sections' in v_definition) = 0 then
    raise exception 'atomic_progress_actor_lock_or_audit_contract_missing';
  end if;

  if position('service_role' in lower(v_definition)) > 0 then
    raise exception 'atomic_progress_must_not_depend_on_service_role';
  end if;
end;
$$;
