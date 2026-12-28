-- Structural acceptance for the server-only Marketplace public RPC boundary.
-- Execute against the target database after applying the staged ACL migration.

do $$
declare
  v_signature regprocedure;
  v_name text;
begin
  foreach v_name in array array[
    'public.search_independent_marketplace_discovery(text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer)',
    'public.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)',
    'public.preview_independent_marketplace_service_slots(date,uuid[])',
    'public.get_independent_professional_public_profile(uuid)',
    'public.get_independent_professional_booking_options(uuid)',
    'public.get_independent_professional_reputation(uuid)',
    'public.get_independent_professional_reputations(uuid[])'
  ] loop
    v_signature := v_name::regprocedure;
    if has_function_privilege('anon', v_signature, 'EXECUTE')
       or has_function_privilege('authenticated', v_signature, 'EXECUTE')
       or not has_function_privilege('service_role', v_signature, 'EXECUTE') then
      raise exception 'marketplace_active_public_rpc_acl_invalid: %', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)',
    'public.filter_independent_marketplace_available_services(date,uuid[])',
    'private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)'
  ] loop
    v_signature := v_name::regprocedure;
    if has_function_privilege('anon', v_signature, 'EXECUTE')
       or has_function_privilege('authenticated', v_signature, 'EXECUTE')
       or has_function_privilege('service_role', v_signature, 'EXECUTE') then
      raise exception 'marketplace_retired_rpc_still_executable: %', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)',
    'private.get_independent_professional_public_profile(uuid)',
    'private.get_independent_professional_booking_options(uuid)',
    'private.get_independent_professional_reputation(uuid)',
    'private.get_independent_professional_reputations(uuid[])'
  ] loop
    v_signature := v_name::regprocedure;
    if has_function_privilege('anon', v_signature, 'EXECUTE')
       or has_function_privilege('authenticated', v_signature, 'EXECUTE')
       or not has_function_privilege('service_role', v_signature, 'EXECUTE') then
      raise exception 'marketplace_private_dependency_acl_invalid: %', v_name;
    end if;
  end loop;

  if has_schema_privilege('anon', 'private', 'USAGE')
     or has_schema_privilege('authenticated', 'private', 'USAGE')
     or not has_schema_privilege('service_role', 'private', 'USAGE') then
    raise exception 'marketplace_private_schema_usage_acl_invalid';
  end if;

  raise notice 'PASS — seven active public RPCs and five private dependencies are service_role-only; three legacy functions are fully revoked';
end;
$$;
