CREATE OR REPLACE FUNCTION public.subscription_invoice_line_draft_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_status text;
BEGIN
  SELECT i.status INTO v_status
  FROM public.subscription_invoices i
  WHERE i.id = NEW.invoice_id
    AND i.provider_account_id = NEW.provider_account_id
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'draft' THEN
    RAISE EXCEPTION 'subscription_invoice_lines_require_draft_invoice';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.subscription_payment_invoice_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_currency text;
  v_invoice_status text;
BEGIN
  SELECT i.currency_code, i.status
  INTO v_currency, v_invoice_status
  FROM public.subscription_invoices i
  WHERE i.id = NEW.invoice_id
    AND i.provider_account_id = NEW.provider_account_id
  FOR UPDATE;

  IF NOT FOUND OR v_invoice_status <> 'open' THEN
    RAISE EXCEPTION 'subscription_payment_requires_open_invoice';
  END IF;
  NEW.currency_code := v_currency;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.subscription_validate_provider_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_provider_type text;
  v_provider_status text;
  v_audience text;
  v_currency text;
  v_amount bigint;
  v_interval text;
BEGIN
  SELECT
    pa.provider_type,
    pa.status,
    sp.audience,
    pv.currency_code,
    pv.amount_minor,
    pv.billing_interval
  INTO
    v_provider_type,
    v_provider_status,
    v_audience,
    v_currency,
    v_amount,
    v_interval
  FROM public.provider_accounts pa
  JOIN public.subscription_plan_versions pv
    ON pv.id = NEW.plan_version_id
  JOIN public.subscription_plans sp
    ON sp.id = pv.plan_id
  WHERE pa.id = NEW.provider_account_id
    AND sp.active
    AND pv.sales_enabled
    AND pv.sales_starts_at <= now()
    AND (pv.sales_ends_at IS NULL OR pv.sales_ends_at > now())
  FOR SHARE OF pa, pv, sp;

  IF NOT FOUND OR v_provider_status <> 'active' THEN
    RAISE EXCEPTION 'subscription_provider_or_plan_unavailable';
  END IF;
  IF v_audience <> 'both' AND v_audience <> v_provider_type THEN
    RAISE EXCEPTION 'subscription_plan_provider_type_mismatch';
  END IF;

  NEW.billing_interval := v_interval;
  NEW.currency_code := v_currency;
  NEW.amount_minor := v_amount;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_subscription_plan_version_feature(
  p_plan_version_id uuid,
  p_feature_id uuid,
  p_feature_value jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_type text;
  v_enabled boolean;
  v_sales_enabled boolean;
  v_actor uuid := auth.uid();
BEGIN
  IF NOT coalesce(private.is_platform_admin(), false) THEN
    RAISE EXCEPTION 'platform_admin_required';
  END IF;

  SELECT f.value_type, f.active
  INTO v_type, v_enabled
  FROM public.subscription_features f
  WHERE f.id = p_feature_id;

  IF NOT FOUND OR NOT v_enabled THEN
    RAISE EXCEPTION 'active_subscription_feature_required';
  END IF;

  SELECT pv.sales_enabled
  INTO v_sales_enabled
  FROM public.subscription_plan_versions pv
  WHERE pv.id = p_plan_version_id
  FOR UPDATE;

  IF NOT FOUND OR v_sales_enabled THEN
    RAISE EXCEPTION 'plan_version_must_be_unpublished_to_edit_features';
  END IF;

  IF (v_type = 'boolean' AND jsonb_typeof(p_feature_value) <> 'boolean')
     OR (v_type = 'integer' AND (jsonb_typeof(p_feature_value) <> 'number' OR p_feature_value::text !~ '^-?[0-9]+$'))
     OR (v_type = 'number' AND jsonb_typeof(p_feature_value) <> 'number')
     OR (v_type = 'text' AND jsonb_typeof(p_feature_value) <> 'string') THEN
    RAISE EXCEPTION 'subscription_feature_value_type_mismatch';
  END IF;

  INSERT INTO public.subscription_plan_version_features(plan_version_id, feature_id, feature_value)
  VALUES (p_plan_version_id, p_feature_id, p_feature_value)
  ON CONFLICT(plan_version_id, feature_id)
  DO UPDATE SET feature_value = excluded.feature_value
  RETURNING id INTO v_id;

  INSERT INTO public.subscription_catalog_events(entity_type, entity_id, event_type, actor_user_id, event_data)
  VALUES (
    'plan_version_feature', v_id, 'plan_version_feature.saved', v_actor,
    jsonb_build_object('plan_version_id', p_plan_version_id, 'feature_id', p_feature_id)
  );

  RETURN v_id;
END;
$function$;