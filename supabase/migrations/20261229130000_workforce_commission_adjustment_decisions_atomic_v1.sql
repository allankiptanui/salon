-- Commission adjustment decisions are atomic, branch-scoped and payload-idempotent.
-- Existing adjustment creation, no-self-approval constraint and payout RPC remain intact.
begin;

alter table public.staff_commission_adjustments
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text,
  add column if not exists decision_idempotency_key text;

create unique index if not exists commission_adjustment_decision_idempotency_uq
  on public.staff_commission_adjustments(salon_id, decision_idempotency_key)
  where decision_idempotency_key is not null;

create or replace function public.decide_staff_commission_adjustment_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_adjustment uuid,
  p_decision text,
  p_note text,
  p_idempotency_key text
) returns text
language plpgsql
security definer
set search_path = ''
as $adjustment_decision$
declare
  v_role text;
  v_key text;
  v_note text;
  a public.staff_commission_adjustments%rowtype;
  v_existing public.staff_commission_adjustments%rowtype;
begin
  v_key := pg_catalog.btrim(pg_catalog.coalesce(p_idempotency_key, ''));
  v_note := pg_catalog.btrim(pg_catalog.coalesce(p_note, ''));

  if p_actor is null or p_salon is null or p_adjustment is null
    or p_decision not in ('approved', 'rejected')
    or pg_catalog.length(v_key) not between 8 and 100
    or pg_catalog.length(v_note) > 500
    or (p_decision = 'rejected' and pg_catalog.length(v_note) < 8) then
    raise exception 'invalid_commission_adjustment_decision';
  end if;

  select m.role into v_role
  from public.salon_memberships m
  join public.profiles p on p.id = m.user_id
  where m.salon_id = p_salon
    and m.user_id = p_actor
    and m.active
    and p.suspended_at is null
    and p.deleted_at is null;

  if v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_salon::text || ':commission-adjustment-decision:' || v_key, 0)
  );

  select * into v_existing
  from public.staff_commission_adjustments x
  where x.salon_id = p_salon
    and x.decision_idempotency_key = v_key
  for update;

  if found then
    if v_existing.id is distinct from p_adjustment
      or v_existing.reviewed_by is distinct from p_actor
      or v_existing.status is distinct from p_decision
      or pg_catalog.btrim(pg_catalog.coalesce(v_existing.review_note, '')) is distinct from v_note then
      raise exception 'commission_adjustment_decision_idempotency_conflict';
    end if;
    return v_existing.status;
  end if;

  select * into a
  from public.staff_commission_adjustments x
  where x.id = p_adjustment
    and x.salon_id = p_salon
  for update;

  if not found then
    raise exception 'not_found';
  end if;

  if a.created_by = p_actor then
    raise exception 'self_approval_forbidden';
  end if;

  if v_role = 'manager' and not exists (
    select 1 from public.salon_branch_assignments ba
    where ba.salon_id = p_salon
      and ba.user_id = p_actor
      and ba.branch_id = a.branch_id
      and ba.active
  ) then
    raise exception 'forbidden';
  end if;

  if a.status <> 'pending' then
    raise exception 'invalid_commission_adjustment_transition';
  end if;

  update public.staff_commission_adjustments
  set status = p_decision,
      approved_by = case when p_decision = 'approved' then p_actor else null end,
      approved_at = case when p_decision = 'approved' then pg_catalog.now() else null end,
      reviewed_by = p_actor,
      reviewed_at = pg_catalog.now(),
      review_note = nullif(v_note, ''),
      decision_idempotency_key = v_key
  where id = a.id
    and salon_id = p_salon
    and status = 'pending';

  if not found then
    raise exception 'invalid_commission_adjustment_transition';
  end if;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (
    p_actor,
    p_salon,
    'commission.adjustment.' || p_decision,
    'staff_commission_adjustment',
    a.id::text,
    pg_catalog.jsonb_build_object(
      'branch_id', a.branch_id,
      'staff_id', a.staff_id,
      'amount', a.adjustment_amount,
      'decision', p_decision,
      'note', nullif(v_note, '')
    )
  );

  insert into public.notifications(user_id, salon_id, title, body)
  values (
    a.staff_id,
    p_salon,
    'Commission adjustment updated',
    'A commission adjustment of KES ' || a.adjustment_amount || ' is now ' || p_decision || '.'
  );

  return p_decision;
end;
$adjustment_decision$;

revoke all on function public.decide_staff_commission_adjustment_for_salon(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.decide_staff_commission_adjustment_for_salon(uuid, uuid, uuid, text, text, text)
  to service_role;

commit;
