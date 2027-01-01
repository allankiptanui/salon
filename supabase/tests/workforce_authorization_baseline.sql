-- Workforce authorization acceptance: each former characterization case must now reject
-- the unauthorized mutation and preserve state. Positive controls prove assigned reviewers
-- who serve multiple branches can still review requests for an assigned branch.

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
    ('10000000-0000-0000-0000-000000000004', 'Early-start requester', 'staff'),
    ('10000000-0000-0000-0000-000000000005', 'Assigned multi-branch receptionist', 'receptionist'),
    ('10000000-0000-0000-0000-000000000006', 'Assigned branch manager', 'manager'),
    ('10000000-0000-0000-0000-000000000007', 'Unclocked stylist', 'staff'),
    ('10000000-0000-0000-0000-000000000008', 'Other-branch manager', 'manager');

  INSERT INTO public.salons (id, name, slug)
  VALUES ('20000000-0000-0000-0000-000000000001', 'Fixture Salon', 'fixture-salon');

  INSERT INTO public.salon_branches (id, salon_id, name, code, is_primary) VALUES
    ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Branch A', 'A', true),
    ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Branch B', 'B', false);

  INSERT INTO public.salon_memberships (salon_id, user_id, role) VALUES
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'owner'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'receptionist'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'staff'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'staff'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', 'receptionist'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000006', 'manager'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000007', 'staff'),
    ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000008', 'manager');

  INSERT INTO public.staff_profiles (user_id, salon_id, branch_id) VALUES
    ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
    ('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
    ('10000000-0000-0000-0000-000000000007', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');

  INSERT INTO public.salon_branch_assignments (salon_id, branch_id, user_id, assigned_by) VALUES
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001'),
    ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001');

  -- 1. Clock-out accepts Branch B while mutating an open Branch A shift.
  INSERT INTO public.staff_time_entries (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by)
  VALUES ('40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', now() - interval '4 hours',
    '10000000-0000-0000-0000-000000000002');
  BEGIN
    PERFORM public.record_workforce_time_for_salon(
      '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
      'clock_out', 'branch mismatch rejection', NULL
    );
    RAISE EXCEPTION 'expected attendance_branch_mismatch for case 1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'attendance_branch_mismatch' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.staff_time_entries
    WHERE id='40000000-0000-0000-0000-000000000001' AND clock_out_at IS NOT NULL) THEN
    RAISE EXCEPTION 'case 1 mutated the Branch A shift';
  END IF;
  RAISE NOTICE 'AUTHORIZATION_REJECTION_CONFIRMED 1: cross-branch clock-out rejected; shift unchanged';
  -- Isolate the next scenario; this direct fixture cleanup is not an RPC mutation.
  UPDATE public.staff_time_entries SET clock_out_at=clock_timestamp()
   WHERE id='40000000-0000-0000-0000-000000000001';

  -- 2. Break-start accepts Branch B while mutating a Branch A shift and writes a Branch B break.
  INSERT INTO public.staff_time_entries (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by)
  VALUES ('40000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', now() - interval '3 hours',
    '10000000-0000-0000-0000-000000000002');
  BEGIN
    PERFORM public.record_workforce_time_for_salon(
      '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
      'break_start', 'branch mismatch rejection', 20
    );
    RAISE EXCEPTION 'expected attendance_branch_mismatch for case 2';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'attendance_branch_mismatch' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.staff_time_entries
      WHERE id='40000000-0000-0000-0000-000000000002' AND break_started_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM public.staff_time_breaks WHERE time_entry_id='40000000-0000-0000-0000-000000000002') THEN
    RAISE EXCEPTION 'case 2 mutated attendance or created a break';
  END IF;
  RAISE NOTICE 'AUTHORIZATION_REJECTION_CONFIRMED 2: cross-branch break-start rejected; no break created';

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
  BEGIN
    PERFORM public.record_workforce_time_for_salon(
      '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
      'break_end', 'branch mismatch rejection', NULL
    );
    RAISE EXCEPTION 'expected attendance_branch_mismatch for case 3';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'attendance_branch_mismatch' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.staff_time_breaks
    WHERE id='50000000-0000-0000-0000-000000000003' AND ended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'case 3 ended a break from another branch';
  END IF;
  RAISE NOTICE 'AUTHORIZATION_REJECTION_CONFIRMED 3: cross-branch break-end rejected; break unchanged';

  -- The rejected cross-branch attempt left this row open; close it for deterministic fixture selection.
  UPDATE public.staff_time_entries SET clock_out_at=clock_timestamp()
   WHERE id='40000000-0000-0000-0000-000000000003';

  -- 6. A break row with a different branch than its parent attendance entry is rejected.
  UPDATE public.staff_time_entries
     SET clock_out_at=clock_timestamp()
   WHERE salon_id='20000000-0000-0000-0000-000000000001'
     AND staff_id='10000000-0000-0000-0000-000000000002'
     AND clock_out_at IS NULL;
  INSERT INTO public.staff_time_entries
    (id, salon_id, branch_id, staff_id, clock_in_at, recorded_by, break_started_at)
  VALUES ('40000000-0000-0000-0000-000000000005',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002', now() - interval '2 hours',
    '10000000-0000-0000-0000-000000000002', now() - interval '10 minutes');
  INSERT INTO public.staff_time_breaks
    (id, salon_id, branch_id, staff_id, time_entry_id, started_at, started_by, planned_minutes, expected_end_at)
  VALUES ('50000000-0000-0000-0000-000000000005',
    '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000005',
    now() - interval '10 minutes', '10000000-0000-0000-0000-000000000002', 20, now() + interval '10 minutes');
  IF (SELECT count(*) FROM public.staff_time_entries
       WHERE salon_id='20000000-0000-0000-0000-000000000001'
         AND staff_id='10000000-0000-0000-0000-000000000002'
         AND clock_out_at IS NULL) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.staff_time_entries
       WHERE id='40000000-0000-0000-0000-000000000005'
         AND clock_out_at IS NULL AND break_started_at IS NOT NULL)
     OR NOT EXISTS (SELECT 1 FROM public.staff_time_breaks
       WHERE id='50000000-0000-0000-0000-000000000005'
         AND time_entry_id='40000000-0000-0000-0000-000000000005'
         AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'case 6 fixture preconditions are invalid';
  END IF;
  BEGIN
    PERFORM public.record_workforce_time_for_salon(
      '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001',
      'break_end', 'inconsistent break metadata', NULL
    );
    RAISE EXCEPTION 'expected break_entry_mismatch for case 6';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'break_entry_mismatch' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.staff_time_breaks
    WHERE id='50000000-0000-0000-0000-000000000005' AND ended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'case 6 ended a break whose branch did not match its attendance entry';
  END IF;
  RAISE NOTICE 'INTEGRITY_REJECTION_CONFIRMED 6: mismatched break-to-entry branch rejected; break unchanged';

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
  BEGIN
    PERFORM public.review_staff_break_extension_for_salon(
      '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001',
      v_request, 'approved', NULL
    );
    RAISE EXCEPTION 'expected self_review_forbidden for case 4';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'self_review_forbidden' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.staff_break_extension_requests
    WHERE id=v_request AND status='pending' AND reviewed_by IS NULL) THEN
    RAISE EXCEPTION 'case 4 self-review rejection did not preserve pending request';
  END IF;
  PERFORM public.review_staff_break_extension_for_salon(
    '10000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001',
    v_request, 'approved', NULL
  );
  IF NOT EXISTS (SELECT 1 FROM public.staff_break_extension_requests
    WHERE id=v_request AND status='approved'
      AND reviewed_by='10000000-0000-0000-0000-000000000005') THEN
    RAISE EXCEPTION 'positive control failed: assigned multi-branch reviewer could not approve break extension';
  END IF;
  RAISE NOTICE 'SELF_REVIEW_REJECTED 4; POSITIVE_CONTROL_PASSED: assigned multi-branch receptionist approved break extension';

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
  -- A pending request is not permission to work; no attendance row exists yet.
  INSERT INTO public.appointments(
    id,salon_id,branch_id,customer_id,staff_id,status,payment_status,starts_at,ends_at
  ) VALUES (
    '60000000-0000-0000-0000-000000000000',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000004',
    'waiting','paid',now(),now()+interval '1 hour'
  );
  BEGIN
    PERFORM public.set_appointment_status_for_salon(
      '10000000-0000-0000-0000-000000000006',
      '20000000-0000-0000-0000-000000000001',
      '60000000-0000-0000-0000-000000000000',
      'in_service'
    );
    RAISE EXCEPTION 'expected stylist_not_clocked_in for pending early-start request';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'stylist_not_clocked_in' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.appointments
    WHERE id='60000000-0000-0000-0000-000000000000'
      AND status='waiting' AND service_started_at IS NULL) THEN
    RAISE EXCEPTION 'pending early-start request incorrectly allowed service commencement';
  END IF;

  UPDATE public.salon_memberships SET role = 'manager'
   WHERE salon_id = '20000000-0000-0000-0000-000000000001'
     AND user_id = '10000000-0000-0000-0000-000000000004';
  BEGIN
    PERFORM public.review_staff_early_start_for_salon(
      '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001',
      v_request, 'approved', 'Self approval must be denied'
    );
    RAISE EXCEPTION 'expected self_review_forbidden for case 5';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'self_review_forbidden' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.staff_early_start_requests
    WHERE id=v_request AND status='pending' AND reviewed_by IS NULL) THEN
    RAISE EXCEPTION 'case 5 self-review rejection did not preserve pending request';
  END IF;
  UPDATE public.salon_memberships SET role='staff'
   WHERE salon_id='20000000-0000-0000-0000-000000000001'
     AND user_id='10000000-0000-0000-0000-000000000004';
  -- Receptionists are no longer authorised to approve early starts.
  BEGIN
    PERFORM public.review_staff_early_start_for_salon(
      '10000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001',
      v_request, 'approved', 'Receptionist approval attempt'
    );
    RAISE EXCEPTION 'expected forbidden for receptionist early-start review';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'forbidden' THEN RAISE; END IF;
  END;

  -- A manager assigned only to Branch B cannot approve a Branch A request.
  BEGIN
    PERFORM public.review_staff_early_start_for_salon(
      '10000000-0000-0000-0000-000000000008', '20000000-0000-0000-0000-000000000001',
      v_request, 'approved', 'Wrong branch manager attempt'
    );
    RAISE EXCEPTION 'expected forbidden for wrong-branch manager';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'forbidden' THEN RAISE; END IF;
  END;

  -- A decision without a substantive reason is rejected and leaves the request pending.
  BEGIN
    PERFORM public.review_staff_early_start_for_salon(
      '10000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000001',
      v_request, 'approved', NULL
    );
    RAISE EXCEPTION 'expected review_note_required';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'review_note_required' THEN RAISE; END IF;
  END;

  PERFORM public.review_staff_early_start_for_salon(
    '10000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000001',
    v_request, 'approved', 'Manager approved early attendance'
  );
  IF NOT EXISTS (SELECT 1 FROM public.staff_early_start_requests
    WHERE id=v_request AND status='approved'
      AND reviewed_by='10000000-0000-0000-0000-000000000006'
      AND time_entry_id IS NOT NULL AND early_started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'positive control failed: assigned branch manager could not approve early-start';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff_time_entries
    WHERE id=(SELECT time_entry_id FROM public.staff_early_start_requests WHERE id=v_request)
      AND salon_id='20000000-0000-0000-0000-000000000001'
      AND branch_id='30000000-0000-0000-0000-000000000001'
      AND staff_id='10000000-0000-0000-0000-000000000004'
      AND clock_out_at IS NULL
      AND recorded_by='10000000-0000-0000-0000-000000000006') THEN
    RAISE EXCEPTION 'early-start approval did not create the stylist attendance entry';
  END IF;

  -- The manager may start the service only because the same stylist has the
  -- approved, open, same-branch attendance entry before scheduled start.
  INSERT INTO public.appointments(
    id,salon_id,branch_id,customer_id,staff_id,status,payment_status,starts_at,ends_at
  ) VALUES (
    '60000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000004',
    'waiting','paid',now(),now()+interval '1 hour'
  );
  PERFORM public.set_appointment_status_for_salon(
    '10000000-0000-0000-0000-000000000006',
    '20000000-0000-0000-0000-000000000001',
    '60000000-0000-0000-0000-000000000001',
    'in_service'
  );
  IF NOT EXISTS (SELECT 1 FROM public.appointments
    WHERE id='60000000-0000-0000-0000-000000000001'
      AND status='in_service' AND service_started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'approved early-start attendance did not permit service commencement';
  END IF;

  -- A second active stylist without any clock-in must be blocked from service.
  INSERT INTO public.staff_hours(salon_id,branch_id,staff_id,weekday,start_time,end_time)
  VALUES ('20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000007',
    v_weekday, (v_local_time-interval '1 hour')::time, time '23:59');
  INSERT INTO public.appointments(
    id,salon_id,branch_id,customer_id,staff_id,status,payment_status,starts_at,ends_at
  ) VALUES (
    '60000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000007',
    'waiting','paid',now(),now()+interval '1 hour'
  );
  BEGIN
    PERFORM public.set_appointment_status_for_salon(
      '10000000-0000-0000-0000-000000000006',
      '20000000-0000-0000-0000-000000000001',
      '60000000-0000-0000-0000-000000000002',
      'in_service'
    );
    RAISE EXCEPTION 'expected stylist_not_clocked_in';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'stylist_not_clocked_in' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.appointments
    WHERE id='60000000-0000-0000-0000-000000000002' AND status='waiting'
      AND service_started_at IS NULL) THEN
    RAISE EXCEPTION 'unclocked stylist service attempt mutated appointment state';
  END IF;

  -- An open break blocks service commencement even when attendance is active.
  UPDATE public.salon_memberships SET role='staff'
   WHERE salon_id='20000000-0000-0000-0000-000000000001'
     AND user_id='10000000-0000-0000-0000-000000000003';
  INSERT INTO public.appointments(
    id,salon_id,branch_id,customer_id,staff_id,status,payment_status,starts_at,ends_at
  ) VALUES (
    '60000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000003',
    'waiting','paid',now(),now()+interval '1 hour'
  );
  BEGIN
    PERFORM public.set_appointment_status_for_salon(
      '10000000-0000-0000-0000-000000000006',
      '20000000-0000-0000-0000-000000000001',
      '60000000-0000-0000-0000-000000000003',
      'in_service'
    );
    RAISE EXCEPTION 'expected stylist_on_break';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'stylist_on_break' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.appointments
    WHERE id='60000000-0000-0000-0000-000000000003'
      AND status='waiting' AND service_started_at IS NULL) THEN
    RAISE EXCEPTION 'active-break service attempt mutated appointment state';
  END IF;

  RAISE NOTICE 'SELF_REVIEW_REJECTED 5; MANAGER_APPROVAL_PASSED; EARLY_ATTENDANCE_SERVICE_GATE_PASSED; ACTIVE_BREAK_GATE_PASSED';

  RAISE NOTICE 'WORKFORCE_AUTHORIZATION_ACCEPTANCE_COMPLETE: five former defects rejected and valid assigned reviews retained';
END
$workforce_baseline$;
