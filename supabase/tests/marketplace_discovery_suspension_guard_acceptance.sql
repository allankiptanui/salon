-- Structural acceptance checks for Marketplace public discovery suspension guards.
-- Run after 20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql.
-- Read-only: inspects function definitions and existing public RPC grants.

DO $acceptance$
DECLARE
  v_definition text;
  v_name text;
  v_public_name text;
  v_expected_delegate text;
BEGIN
  -- Newly corrected legacy private RPCs must filter the professional owner.
  FOREACH v_name IN ARRAY ARRAY[
    'get_independent_professional_booking_options',
    'search_independent_marketplace',
    'get_independent_professional_reputation'
  ]
  LOOP
    SELECT pg_get_functiondef(p.oid)
      INTO v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private'
      AND p.proname = v_name;

    IF v_definition IS NULL
       OR position('owner_profile' IN v_definition) = 0
       OR position('suspended_at' IN v_definition) = 0
       OR position('deleted_at' IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Missing owner suspension/deletion guard: private.%', v_name;
    END IF;
  END LOOP;

  -- Existing protected private implementations must retain their owner-state checks.
  FOREACH v_name IN ARRAY ARRAY[
    'get_independent_professional_public_profile',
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
       OR position('deleted_at' IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Existing private owner guard missing: private.%', v_name;
    END IF;
  END LOOP;

  -- Public wrapper -> guarded private implementation call graph.
  FOR v_public_name, v_expected_delegate IN
    SELECT *
    FROM (VALUES
      ('get_independent_professional_booking_options', 'private.get_independent_professional_booking_options'),
      ('get_independent_professional_public_profile', 'private.get_independent_professional_public_profile'),
      ('get_independent_professional_reputation', 'private.get_independent_professional_reputation'),
      ('get_independent_professional_reputations', 'private.get_independent_professional_reputations'),
      ('search_independent_marketplace', 'private.search_independent_marketplace'),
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

    IF NOT has_function_privilege('anon', (
      SELECT p.oid FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = v_public_name
      LIMIT 1
    ), 'EXECUTE')
    OR NOT has_function_privilege('authenticated', (
      SELECT p.oid FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = v_public_name
      LIMIT 1
    ), 'EXECUTE') THEN
      RAISE EXCEPTION 'Expected public discovery RPC grants changed: public.%', v_public_name;
    END IF;
  END LOOP;


  -- Batch reputation RPC must funnel every requested provider through the guarded single-provider RPC.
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

  -- These public availability RPCs enforce owner state directly in their bodies.
  FOREACH v_name IN ARRAY ARRAY[
    'filter_independent_marketplace_available_services',
    'preview_independent_marketplace_service_slots'
  ]
  LOOP
    SELECT pg_get_functiondef(p.oid)
      INTO v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_name;

    IF v_definition IS NULL
       OR position('suspended_at' IN v_definition) = 0
       OR position('deleted_at' IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Public availability RPC missing owner guard: public.%', v_name;
    END IF;
  END LOOP;

  -- The composed discovery RPC delegates to the guarded nearby search wrapper.
  SELECT pg_get_functiondef(p.oid)
    INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'search_independent_marketplace_discovery';

  IF v_definition IS NULL
     OR position('search_independent_marketplace_nearby' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Composed public discovery RPC bypasses the guarded nearby search';
  END IF;
END;
$acceptance$;
