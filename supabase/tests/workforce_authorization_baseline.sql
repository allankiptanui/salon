-- Baseline characterization: these assertions prove the five known authorization
-- defects are reproducible against the current production RPC bodies. A passing run
-- means each vulnerability was reproduced (not that the policy is acceptable).
-- Once forward corrections are applied, invert these assertions to require rejection.

DO $workforce_baseline$
DECLARE
  v_result uuid;
  v_request uuid;
  v_local_time time;
  v_start_time time;
  v_end_time time;
  v_weekday smallint;
BEGIN
  INSERT INTO public.profiles (id, full_name, role) VALUES
    ('10000000-0000-0000-0000-000000000001', 'Fixture owner', 'owner'),
    ('10000000-0000-0000-0000-000000000002', 'Multi-branch receptionist', 'receptionist'),
    ('10000000-0000-0000-0000-000000000003', 'Break requester', 'staff'),
    ('10000000-0000-0000-0000-000000000004', 'Early-start requester', 'staff');

  INSERT INTO public.salons (id, name, slug)
  VALUES ('20000000-0000-0000-0000-000000000001', 'Fixture Salon', 'fixture-salon');

  INSERT INTO public.salon_branches (id, salon_id, name, code, is_primary) VALUES
    ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Branch A', 'A', true),
    ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Branch B', 'B', false);

  INSERT INTO public.salon_memberships (salon_id, user_id, role) VALUES
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'owner'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'receptionist'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'staff'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'staff');

  INSERT INTO public.staff_profiles (user_id, salon_id, branch_id) VALUES
    ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
    ('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');

  INSERT INTO public.salon_branch_assignments (salon_id, branch_id, user_id, assigned_by) VALUES
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001');

  -- 1. Clock-out accepts Branch B while mutating an open Branch A shift.
  INSERT INTO public.staff_time_entries (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by)
  VALUES ('40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', now() - interval '4 hours',
    '10000000-0000-0000-0000-000000000002');
  PERFORM public.record_workforce_time_for_salon(
    '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
    'clock_out', 'baseline branch mismatch', NULL
  );
  IF NOT EXISTS (SELECT 1 FROM public.staff_time_entries
    WHERE id = '40000000-0000-0000-0000-000000000001'
      AND branch_id = '30000000-0000-0000-0000-000000000001' AND clock_out_at IS NOT NULL) THEN
    RAISE EXCEPTION 'baseline case 1 not reproduced: clock-out was not applied to Branch A';
  END IF;
  RAISE NOTICE 'BASELINE_FAILURE_CONFIRMED 1: cross-branch clock-out mutated Branch A shift using Branch B context';

  -- 2. Break-start accepts Branch B while mutating a Branch A shift and writes a Branch B break.
  INSERT INTO public.staff_time_entries (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by)
  VALUES ('40000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', now() - interval '3 hours',
    '10000000-0000-0000-0000-000000000002');
  PERFORM public.record_workforce_time_for_salon(
    '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
    'break_start', 'baseline branch mismatch', 20
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_time_entries e
    JOIN public.staff_time_breaks b ON b.time_entry_id = e.id
    WHERE e.id = '40000000-0000-0000-0000-000000000002'
      AND e.branch_id = '30000000-0000-0000-0000-000000000001'
      AND e.break_started_at IS NOT NULL
      AND b.branch_id = '30000000-0000-0000-0000-000000000002'
  ) THEN
    RAISE EXCEPTION 'baseline case 2 not reproduced: cross-branch break state was not created';
  END IF;
  RAISE NOTICE 'BASELINE_FAILURE_CONFIRMED 2: cross-branch break-start mutated Branch A shift and recorded break under Branch B';

  -- Close the first scenario's shift so the shared actor's next open-shift lookup
  -- deterministically targets the dedicated Branch A break-end scenario.
  UPDATE public.staff_time_breaks
     SET ended_at = clock_timestamp(), ended_by = '10000000-0000-0000-0000-000000000002'
   WHERE time_entry_id = '40000000-0000-0000-0000-000000000002' AND ended_at IS NULL;
  UPDATE public.staff_time_entries
     SET break_started_at = NULL, clock_out_at = clock_timestamp()
   WHERE id = '40000000-0000-0000-0000-000000000002';


  -- 3. Break-end accepts Branch B while ending a Branch A break.
  INSERT INTO public.staff_time_entries
    (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by, break_started_at)
  VALUES ('40000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', now() - interval '3 hours',
    '10000000-0000-0000-0000-000000000002', now() - interval '30 minutes');
  INSERT INTO public.staff_time_breaks
    (id, salon_id, branch_id, staff_id, time_entry_id, started_at, started_by, planned_minutes, expected_end_at)
  VALUES ('50000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000003',
    now() - interval '30 minutes', '10000000-0000-0000-0000-000000000002', 20, now() - interval '10 minutes');
  PERFORM public.record_workforce_time_for_salon(
    '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
    'break_end', 'baseline branch mismatch', NULL
  );
  IF NOT EXISTS (SELECT 1 FROM public.staff_time_breaks
    WHERE id = '50000000-0000-0000-0000-000000000003'
      AND branch_id = '30000000-0000-0000-0000-000000000001' AND ended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'baseline case 3 not reproduced: Branch A break was not ended';
  END IF;
  RAISE NOTICE 'BASELINE_FAILURE_CONFIRMED 3: cross-branch break-end ended Branch A break using Branch B context';

  -- 4. A staff member can change to receptionist and approve their own pending break extension.
  INSERT INTO public.staff_time_entries
    (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by, break_started_at)
  VALUES ('40000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000003', now() - interval '1 hour',
    '10000000-0000-0000-0000-000000000003', now() - interval '5 minutes');
  INSERT INTO public.staff_time_breaks
    (id, salon_id, branch_id, staff_id, time_entry_id, started_at, started_by, planned_minutes, expected_end_at)
  VALUES ('50000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000004',
    now() - interval '5 minutes', '10000000-0000-0000-0000-000000000003', 20, now() + interval '15 minutes');
  v_request := public.request_staff_break_extension_for_salon(
    '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000004', 20, 'Need additional recovery time'
  );
  UPDATE public.salon_memberships SET role = 'receptionist'
   WHERE salon_id = '20000000-0000-0000-0000-000000000001'
     AND user_id = '10000000-0000-0000-0000-000000000003';
  PERFORM public.review_staff_break_extension_for_salon(
    '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001',
    v_request, 'approved', NULL
  );
  IF NOT EXISTS (SELECT 1 FROM public.staff_break_extension_requests
    WHERE id = v_request AND status = 'approved'
      AND staff_id = '10000000-0000-0000-0000-000000000003'
      AND reviewed_by = staff_id) THEN
    RAISE EXCEPTION 'baseline case 4 not reproduced: self-review was not accepted';
  END IF;
  RAISE NOTICE 'BASELINE_FAILURE_CONFIRMED 4: requester changed staff -> receptionist and approved own break extension';

  -- 5. A staff member can change to receptionist and approve their own pending early-start request.
  v_local_time := (now() AT TIME ZONE 'Africa/Nairobi')::time;
  v_weekday := extract(dow FROM (now() AT TIME ZONE 'Africa/Nairobi'))::smallint;
  IF v_local_time < time '23:54' THEN
    v_start_time := (v_local_time + interval '5 minutes')::time;
    v_end_time := CASE WHEN v_start_time > time '22:59'
      THEN time '23:59:59' ELSE (v_start_time + interval '1 hour')::time END;
    INSERT INTO public.staff_hours (salon_id, branch_id, staff_id, weekday, start_time, end_time)
    VALUES ('20000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004',
      v_weekday, v_start_time, v_end_time);
    v_request := public.submit_staff_early_start_for_salon(
      '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000001', 'Need to prepare before opening'
    );
  ELSE
    -- At the final minutes of the Nairobi day, seed the equivalent pending request
    -- to avoid a date-boundary race in the production submission routine.
    INSERT INTO public.staff_early_start_requests
      (salon_id, branch_id, staff_id, scheduled_start_at, reason)
    VALUES ('20000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004',
      now() + interval '1 hour', 'Need to prepare before opening')
    RETURNING id INTO v_request;
  END IF;
  UPDATE public.salon_memberships SET role = 'receptionist'
   WHERE salon_id = '20000000-0000-0000-0000-000000000001'
     AND user_id = '10000000-0000-0000-0000-000000000004';
  PERFORM public.review_staff_early_start_for_salon(
    '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001',
    v_request, 'approved', NULL
  );
  IF NOT EXISTS (SELECT 1 FROM public.staff_early_start_requests
    WHERE id = v_request AND status = 'approved'
      AND staff_id = '10000000-0000-0000-0000-000000000004'
      AND reviewed_by = staff_id) THEN
    RAISE EXCEPTION 'baseline case 5 not reproduced: self-review was not accepted';
  END IF;
  RAISE NOTICE 'BASELINE_FAILURE_CONFIRMED 5: requester changed staff -> receptionist and approved own early-start request';

  RAISE NOTICE 'WORKFORCE_BASELINE_COMPLETE: all five known authorization defects reproduced against current RPC definitions';
END
$workforce_baseline$;
