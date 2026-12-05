begin;

-- Phase 1 staging verification. Run AFTER migrations 0001–0011.
-- Read-only assertions except the rate-limit smoke test, which is rolled back.
do $verify$
declare
  v_salon uuid;
  v_branch uuid;
  v_key text := 'phase1-verification-' || txid_current()::text;
  v_ok boolean;
begin
  select id into v_salon from public.salons where slug='lilland-salon' and active;
  if v_salon is null then raise exception 'FAIL: default Lilland salon missing'; end if;

  select id into v_branch from public.salon_branches
    where salon_id=v_salon and is_primary and active;
  if v_branch is null then raise exception 'FAIL: active primary branch missing'; end if;

  if exists(select 1 from public.salon_services where salon_id is null)
    then raise exception 'FAIL: salon_services contains null salon_id'; end if;
  if exists(select 1 from public.staff_profiles where salon_id is null or branch_id is null)
    then raise exception 'FAIL: staff_profiles contains incomplete tenant/branch ownership'; end if;
  if exists(select 1 from public.staff_services where salon_id is null)
    then raise exception 'FAIL: staff_services contains null salon_id'; end if;
  if exists(select 1 from public.staff_hours where salon_id is null or branch_id is null)
    then raise exception 'FAIL: staff_hours contains incomplete tenant/branch ownership'; end if;
  if exists(select 1 from public.appointments where salon_id is null or branch_id is null)
    then raise exception 'FAIL: appointments contains incomplete tenant/branch ownership'; end if;
  if exists(select 1 from public.appointments a
    where not exists(select 1 from public.salon_customers c
      where c.salon_id=a.salon_id and c.customer_id=a.customer_id))
    then raise exception 'FAIL: appointment customer lacks salon association'; end if;
  if exists(select 1 from public.gallery_images where salon_id is null)
    then raise exception 'FAIL: gallery_images contains null salon_id'; end if;
  if exists(select 1 from public.notifications where salon_id is null)
    then raise exception 'FAIL: notifications contains null salon_id'; end if;
  if exists(select 1 from public.audit_logs where salon_id is null)
    then raise exception 'FAIL: audit_logs contains null salon_id'; end if;

  if to_regprocedure('public.consume_rate_limit(text,integer,integer)') is null
    then raise exception 'FAIL: distributed rate limit RPC missing'; end if;
  if to_regprocedure('public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text)') is null
    then raise exception 'FAIL: tenant booking RPC missing'; end if;
  if to_regprocedure('public.set_appointment_status_for_salon(uuid,uuid,uuid,text)') is null
    then raise exception 'FAIL: tenant status RPC missing'; end if;
  if to_regprocedure('public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb)') is null
    then raise exception 'FAIL: tenant staff RPC missing'; end if;
  if to_regprocedure('public.dashboard_metrics_for_salon(uuid,uuid,timestamptz)') is null
    then raise exception 'FAIL: tenant dashboard RPC missing'; end if;

  if not (select relrowsecurity from pg_class where oid='public.salon_memberships'::regclass)
    then raise exception 'FAIL: salon_memberships RLS is disabled'; end if;
  if not (select relrowsecurity from pg_class where oid='public.salon_customers'::regclass)
    then raise exception 'FAIL: salon_customers RLS is disabled'; end if;
  if not (select relrowsecurity from pg_class where oid='public.appointments'::regclass)
    then raise exception 'FAIL: appointments RLS is disabled'; end if;

  -- Atomic shared limiter smoke test: allow 2, reject the 3rd, then rollback.
  if not public.consume_rate_limit(v_key,2,60) then raise exception 'FAIL: limiter rejected first hit'; end if;
  if not public.consume_rate_limit(v_key,2,60) then raise exception 'FAIL: limiter rejected second hit'; end if;
  v_ok := public.consume_rate_limit(v_key,2,60);
  if v_ok then raise exception 'FAIL: limiter allowed hit beyond configured limit'; end if;

  raise notice 'PASS: Phase 1 schema, backfill, tenant RPC and rate-limit checks succeeded for salon % / branch %',v_salon,v_branch;
end;
$verify$;

-- Keep the smoke-test counter out of the database after verification.
delete from public.api_rate_limits where key_hash=md5('phase1-verification-' || txid_current()::text);

commit;
