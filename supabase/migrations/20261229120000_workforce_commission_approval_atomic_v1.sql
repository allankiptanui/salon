-- Commission approval is a single transaction with authorization revalidation,
-- immutable audit persistence and transactional in-app notification/outbox enqueue.
begin;

alter table public.staff_commission_ledger
  add column if not exists approved_at timestamptz;

create or replace function public.approve_staff_commission_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_ledger uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $commission_approval$
declare
  v_role text;
  e public.staff_commission_ledger%rowtype;
begin
  if p_actor is null or p_salon is null or p_ledger is null then
    raise exception 'invalid_commission_approval';
  end if;

  select m.role
    into v_role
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

  select *
    into e
  from public.staff_commission_ledger l
  where l.id = p_ledger
    and l.salon_id = p_salon
  for update;

  if not found then
    raise exception 'not_found';
  end if;

  if e.staff_id = p_actor then
    raise exception 'self_approval_forbidden';
  end if;

  if v_role = 'manager' and not exists (
    select 1
    from public.salon_branch_assignments ba
    where ba.salon_id = p_salon
      and ba.user_id = p_actor
      and ba.branch_id = e.branch_id
      and ba.active
  ) then
    raise exception 'forbidden';
  end if;

  -- An identical retry returns the completed result without duplicate audit or notification.
  if e.status = 'approved' and e.approved_by = p_actor then
    return e.id;
  end if;

  if e.status <> 'accrued' then
    raise exception 'invalid_commission_transition';
  end if;

  update public.staff_commission_ledger
  set status = 'approved',
      approved_by = p_actor,
      approved_at = pg_catalog.now()
  where id = e.id
    and salon_id = p_salon
    and status = 'accrued';

  if not found then
    raise exception 'invalid_commission_transition';
  end if;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (
    p_actor,
    p_salon,
    'commission.approved',
    'staff_commission_ledger',
    e.id::text,
    pg_catalog.jsonb_build_object(
      'branch_id', e.branch_id,
      'staff_id', e.staff_id,
      'commission_amount', e.commission_amount,
      'currency', e.currency
    )
  );

  insert into public.notifications(user_id, salon_id, title, body)
  values (
    e.staff_id,
    p_salon,
    'Commission approved',
    'Your commission has been approved and is awaiting payout.'
  );

  return e.id;
end;
$commission_approval$;

revoke all on function public.approve_staff_commission_for_salon(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.approve_staff_commission_for_salon(uuid, uuid, uuid)
  to service_role;

commit;
