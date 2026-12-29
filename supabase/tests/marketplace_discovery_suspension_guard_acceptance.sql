-- Structural acceptance checks for Marketplace discovery and server-only RPC execution.
-- Run against the existing target database after the recorded ACL migration.
-- Read-only: inspects function definitions and effective privileges.

DO $acceptance$
DECLARE
  v_definition text;
  v_name text;
  v_public_name text;
  v_expected_delegate text;
  v_signature regprocedure;
BEGIN
  -- Provider eligibility and owner-state guards must agree across discovery,
  -- profile, booking options and reputation.
  FOREACH v_name IN ARRAY ARRAY[
    'get_independent_professional_public_profile',
    'get_independent_professional_booking_options',
    'get_independent_professional_reputation',
    'search_independent_marketplace_nearby'
  ]
  LOOP
    SELECT pg_get_functiondef(p.oid)
      INTO v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private'
      AND p.proname = v_name;

    IF v_definition IS NULL
       OR position('suspended_at' IN v_definition) = 0
       OR position('deleted_at' IN v_definition) = 0
       OR position('owner_profile' IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Missing owner suspension/deletion guard: private.%', v_name;
    END IF;
  END LOOP;

  SELECT pg_get_functiondef(p.oid)
    INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private'
    AND p.proname = 'get_independent_professional_reputation';

  IF v_definition IS NULL
     OR position('pa.provider_type = ''independent''' IN v_definition) = 0
     OR position('pa.status = ''active''' IN v_definition) = 0
     OR position('s.active = true' IN v_definition) = 0
     OR position('s.publication_status = ''published''' IN v_definition) = 0
     OR position('r.status = ''published''' IN v_definition) = 0
     OR position('a.status = ''completed''' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Reputation eligibility does not match active public provider eligibility';
  END IF;

  -- Public wrappers must delegate to the guarded private implementation.
  FOR v_public_name, v_expected_delegate IN
    SELECT *
    FROM (VALUES
      ('get_independent_professional_booking_options', 'private.get_independent_professional_booking_options'),
      ('get_independent_professional_public_profile', 'private.get_independent_professional_public_profile'),
      ('get_independent_professional_reputation', 'private.get_independent_professional_reputation'),
      ('get_independent_professional_reputations', 'private.get_independent_professional_reputations'),
      ('search_independent_marketplace_nearby', 'private.search_independent_marketplace_nearby')
    ) AS expected(public_name, delegate_name)
  LOOP
    SELECT pg_get_functiondef(p.oid)
      INTO v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_public_name;

    IF v_definition IS NULL
       OR position(v_expected_delegate IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Public Marketplace RPC does not delegate as expected: public.%', v_public_name;
    END IF;
  END LOOP;

  SELECT pg_get_functiondef(p.oid)
    INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private'
    AND p.proname = 'get_independent_professional_reputations';

  IF v_definition IS NULL
     OR position('private.get_independent_professional_reputation' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Batch reputation RPC bypasses the guarded single-provider reputation function';
  END IF;

  -- Every active public Data API entry point is service_role-only.
  FOREACH v_name IN ARRAY ARRAY[
    'public.search_independent_marketplace_discovery(text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer)',
    'public.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)',
    'public.preview_independent_marketplace_service_slots(date,uuid[])',
    'public.get_independent_professional_public_profile(uuid)',
    'public.get_independent_professional_booking_options(uuid)',
    'public.get_independent_professional_reputation(uuid)',
    'public.get_independent_professional_reputations(uuid[])'
  ]
  LOOP
    v_signature := v_name::regprocedure;
    IF has_function_privilege('anon', v_signature, 'EXECUTE')
       OR has_function_privilege('authenticated', v_signature, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Active public Marketplace RPC is not service_role-only: %', v_name;
    END IF;
  END LOOP;

  -- Retired public and private legacy entry points remain unavailable even to service_role.
  FOREACH v_name IN ARRAY ARRAY[
    'public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)',
    'public.filter_independent_marketplace_available_services(date,uuid[])',
    'private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)'
  ]
  LOOP
    v_signature := v_name::regprocedure;
    IF has_function_privilege('anon', v_signature, 'EXECUTE')
       OR has_function_privilege('authenticated', v_signature, 'EXECUTE')
       OR has_function_privilege('service_role', v_signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Retired Marketplace RPC remains executable: %', v_name;
    END IF;
  END LOOP;

  -- Private SECURITY DEFINER dependencies are callable only by service_role.
  FOREACH v_name IN ARRAY ARRAY[
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)',
    'private.get_independent_professional_public_profile(uuid)',
    'private.get_independent_professional_booking_options(uuid)',
    'private.get_independent_professional_reputation(uuid)',
    'private.get_independent_professional_reputations(uuid[])'
  ]
  LOOP
    v_signature := v_name::regprocedure;
    IF has_function_privilege('anon', v_signature, 'EXECUTE')
       OR has_function_privilege('authenticated', v_signature, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Private Marketplace dependency ACL invalid: %', v_name;
    END IF;
  END LOOP;

  IF has_schema_privilege('anon', 'private', 'USAGE')
     OR has_schema_privilege('authenticated', 'private', 'USAGE')
     OR NOT has_schema_privilege('service_role', 'private', 'USAGE') THEN
    RAISE EXCEPTION 'Private schema usage ACL invalid';
  END IF;
END;
$acceptance$;
