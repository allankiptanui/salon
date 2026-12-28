CREATE OR REPLACE FUNCTION public.decide_cash_drawer_open_request_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_approve boolean, p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r public.cash_drawer_open_requests%rowtype;
  v_role text;
  v_session uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_actor AND p.suspended_at IS NULL AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT m.role INTO v_role
  FROM public.salon_memberships m
  WHERE m.salon_id = p_salon AND m.user_id = p_actor AND m.active;

  IF coalesce(v_role, '') NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO r
  FROM public.cash_drawer_open_requests
  WHERE id = p_request AND salon_id = p_salon
  FOR UPDATE;

  IF NOT FOUND OR r.status <> 'pending' THEN
    RAISE EXCEPTION 'request_not_pending';
  END IF;
  IF r.requested_by = p_actor THEN
    RAISE EXCEPTION 'cannot_self_approve';
  END IF;
  IF v_role = 'manager'
     AND NOT public.cash_actor_can_access_branch(p_actor, p_salon, r.branch_id, ARRAY['manager']) THEN
    RAISE EXCEPTION 'branch_forbidden';
  END IF;

  IF p_approve THEN
    v_session := public.open_cash_drawer_for_salon(r.requested_by, p_salon, r.branch_id, r.opening_float);
    UPDATE public.cash_drawer_open_requests
    SET status = 'approved', decided_by = p_actor, decided_at = now(),
        decision_note = nullif(trim(coalesce(p_note, '')), ''), drawer_session_id = v_session
    WHERE id = r.id;
    INSERT INTO public.notifications(user_id, salon_id, title, body)
    VALUES (r.requested_by, p_salon, 'Cash drawer opening approved',
      'Your branch cash drawer is open. Record all cash transactions against the authorised shift.');
  ELSE
    UPDATE public.cash_drawer_open_requests
    SET status = 'rejected', decided_by = p_actor, decided_at = now(),
        decision_note = nullif(trim(coalesce(p_note, '')), '')
    WHERE id = r.id;
    INSERT INTO public.notifications(user_id, salon_id, title, body)
    VALUES (r.requested_by, p_salon, 'Cash drawer opening declined',
      'Your request to open the branch cash drawer was declined. Contact the branch manager.');
  END IF;

  INSERT INTO public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  VALUES (p_actor, p_salon,
    CASE WHEN p_approve THEN 'cash.drawer_open.approved' ELSE 'cash.drawer_open.rejected' END,
    'cash_drawer_open_request', r.id::text,
    jsonb_build_object('branch_id', r.branch_id, 'requested_by', r.requested_by, 'opening_float', r.opening_float));

  RETURN v_session;
END;
$function$;

CREATE OR REPLACE FUNCTION public.decide_cash_expense_request_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_approve boolean, p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r public.cash_expense_approval_requests%rowtype;
  d public.cash_drawer_sessions%rowtype;
  v_role text;
  v_balance integer;
  v_entry uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_actor AND p.suspended_at IS NULL AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT m.role INTO v_role
  FROM public.salon_memberships m
  WHERE m.salon_id = p_salon AND m.user_id = p_actor AND m.active;

  IF coalesce(v_role, '') NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO r
  FROM public.cash_expense_approval_requests
  WHERE id = p_request AND salon_id = p_salon
  FOR UPDATE;

  IF NOT FOUND OR r.status <> 'pending' THEN
    RAISE EXCEPTION 'request_not_pending';
  END IF;
  IF r.requested_by = p_actor THEN
    RAISE EXCEPTION 'cannot_self_approve';
  END IF;
  IF v_role = 'manager'
     AND NOT public.cash_actor_can_access_branch(p_actor, p_salon, r.branch_id, ARRAY['manager']) THEN
    RAISE EXCEPTION 'branch_forbidden';
  END IF;

  IF p_approve THEN
    SELECT * INTO d
    FROM public.cash_drawer_sessions
    WHERE id = r.session_id AND salon_id = p_salon
      AND branch_id = r.branch_id AND closed_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'drawer_required';
    END IF;

    SELECT d.opening_float
      + coalesce(sum(e.amount) FILTER (WHERE e.direction = 'in'), 0)
      - coalesce(sum(e.amount) FILTER (WHERE e.direction = 'out'), 0)
    INTO v_balance
    FROM public.cash_drawer_entries e
    WHERE e.session_id = d.id;

    IF r.amount > v_balance THEN
      RAISE EXCEPTION 'insufficient_drawer_cash';
    END IF;

    INSERT INTO public.cash_drawer_entries(
      salon_id, branch_id, session_id, entry_type, direction, amount,
      category, note, created_by, idempotency_key
    )
    VALUES (
      p_salon, r.branch_id, r.session_id, 'expense', 'out', r.amount,
      r.category, r.note, p_actor, 'approved:' || r.id::text
    )
    RETURNING id INTO v_entry;

    UPDATE public.cash_expense_approval_requests
    SET status = 'approved', decided_by = p_actor, decided_at = now(),
        decision_note = nullif(trim(coalesce(p_note, '')), ''), cash_entry_id = v_entry
    WHERE id = r.id;
  ELSE
    UPDATE public.cash_expense_approval_requests
    SET status = 'rejected', decided_by = p_actor, decided_at = now(),
        decision_note = nullif(trim(coalesce(p_note, '')), '')
    WHERE id = r.id;
  END IF;

  INSERT INTO public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  VALUES (p_actor, p_salon,
    CASE WHEN p_approve THEN 'cash.expense.approved' ELSE 'cash.expense.rejected' END,
    'cash_expense_approval_request', r.id::text,
    jsonb_build_object('branch_id', r.branch_id, 'amount', r.amount, 'category', r.category, 'requester', r.requested_by));

  RETURN v_entry;
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_customer_reward_redemption_for_salon(
  p_actor uuid, p_salon uuid, p_redemption uuid, p_action text, p_reason text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  r public.customer_reward_redemptions%rowtype;
  v_tx uuid;
  v_status text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_actor AND p.suspended_at IS NULL AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT m.role INTO v_role
  FROM public.salon_memberships m
  WHERE m.salon_id = p_salon AND m.user_id = p_actor AND m.active;

  IF coalesce(v_role, '') NOT IN ('manager', 'admin', 'owner') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO r
  FROM public.customer_reward_redemptions
  WHERE id = p_redemption AND salon_id = p_salon
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  IF v_role = 'manager' AND (
    r.branch_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.salon_branch_assignments ba
      WHERE ba.salon_id = p_salon AND ba.user_id = p_actor
        AND ba.branch_id = r.branch_id AND ba.active
    )
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF p_action = 'approve' THEN
    IF r.status <> 'requested' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    v_status := 'approved';
    UPDATE public.customer_reward_redemptions
    SET status = v_status, approved_by = p_actor, updated_at = now()
    WHERE id = r.id;
  ELSIF p_action = 'redeem' THEN
    IF r.status <> 'approved' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    v_status := 'redeemed';
    UPDATE public.customer_reward_redemptions
    SET status = v_status, redeemed_by = p_actor, redeemed_at = now(), updated_at = now()
    WHERE id = r.id;
  ELSIF p_action = 'reject' THEN
    IF r.status <> 'requested' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    v_status := 'rejected';
    UPDATE public.customer_reward_redemptions
    SET status = v_status, updated_at = now()
    WHERE id = r.id;

    INSERT INTO public.customer_loyalty_transactions(
      salon_id, customer_id, points, source, reference_id, description, created_by
    )
    VALUES (
      p_salon, r.customer_id, r.points_debited, 'admin_adjustment', r.id,
      'Points returned for rejected reward redemption', p_actor
    )
    ON CONFLICT(salon_id, customer_id, source, reference_id)
    DO NOTHING
    RETURNING id INTO v_tx;

    IF v_tx IS NOT NULL THEN
      INSERT INTO public.customer_loyalty_accounts(
        salon_id, customer_id, points_balance, lifetime_points, updated_at
      )
      VALUES (p_salon, r.customer_id, r.points_debited, 0, now())
      ON CONFLICT(salon_id, customer_id)
      DO UPDATE SET points_balance = public.customer_loyalty_accounts.points_balance + excluded.points_balance,
                    updated_at = now();
    END IF;
  ELSE
    RAISE EXCEPTION 'invalid_action';
  END IF;

  INSERT INTO public.notifications(user_id, salon_id, title, body)
  VALUES (
    r.customer_id, p_salon, 'Reward redemption updated',
    CASE WHEN v_status = 'approved' THEN 'Your reward request was approved. Present your code at the selected branch.'
         WHEN v_status = 'redeemed' THEN 'Your reward has been marked as collected.'
         ELSE 'Your reward request was declined and points were returned.' END
  );

  INSERT INTO public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  VALUES (
    p_actor, p_salon, 'reward_redemption.' || v_status, 'customer_reward_redemption',
    r.id::text, jsonb_build_object('reason', p_reason, 'branch_id', r.branch_id)
  );

  RETURN v_status;
END;
$function$;

REVOKE ALL ON FUNCTION public.decide_cash_drawer_open_request_for_salon(uuid, uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_cash_drawer_open_request_for_salon(uuid, uuid, uuid, boolean, text) TO service_role;

REVOKE ALL ON FUNCTION public.decide_cash_expense_request_for_salon(uuid, uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_cash_expense_request_for_salon(uuid, uuid, uuid, boolean, text) TO service_role;

REVOKE ALL ON FUNCTION public.review_customer_reward_redemption_for_salon(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_customer_reward_redemption_for_salon(uuid, uuid, uuid, text, text) TO service_role;