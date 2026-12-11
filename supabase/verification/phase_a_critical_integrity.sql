-- Phase A critical integrity verification.
-- READ ONLY: run against the existing Supabase project after local source changes.
-- This script does not modify data, grants, policies, functions or migration history.

with public_tables as (
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p')
), checks as (
  select 'public_tables_without_rls'::text as check_name, count(*)::bigint as failures
  from public_tables where not relrowsecurity

  union all
  select 'browser_unsafe_table_privileges', count(*)::bigint
  from public_tables t
  cross join (values ('anon'), ('authenticated')) roles(role_name)
  where has_table_privilege(roles.role_name, t.oid, 'TRUNCATE')
     or has_table_privilege(roles.role_name, t.oid, 'TRIGGER')
     or has_table_privilege(roles.role_name, t.oid, 'REFERENCES')

  union all
  select 'appointment_table_browser_select_grants', count(*)::bigint
  from public_tables t
  cross join (values ('anon'), ('authenticated')) roles(role_name)
  where t.relname = 'appointments'
    and has_table_privilege(roles.role_name, t.oid, 'SELECT')

  union all
  select 'branch_helper_anon_execute', case
    when has_function_privilege('anon', 'public.can_read_salon_branch(uuid,uuid)', 'EXECUTE') then 1 else 0 end

  union all
  select 'branch_helper_authenticated_execute_missing', case
    when has_function_privilege('authenticated', 'public.can_read_salon_branch(uuid,uuid)', 'EXECUTE') then 0 else 1 end

  union all
  select 'appointments_missing_branch_or_service', count(*)::bigint
  from public.appointments a
  where a.branch_id is null or a.service_id is null

  union all
  select 'appointments_branch_or_service_cross_salon', count(*)::bigint
  from public.appointments a
  left join public.salon_branches b on b.id = a.branch_id and b.salon_id = a.salon_id
  left join public.salon_services s on s.id = a.service_id and s.salon_id = a.salon_id
  where b.id is null or s.id is null

  union all
  select 'payments_missing_or_mismatched_appointment', count(*)::bigint
  from public.salon_payments p
  left join public.appointments a on a.id = p.appointment_id and a.salon_id = p.salon_id
  where a.id is null

  union all
  select 'duplicate_payment_idempotency_keys', count(*)::bigint
  from (
    select salon_id, idempotency_key
    from public.salon_payments
    group by salon_id, idempotency_key
    having count(*) > 1
  ) duplicates

  union all
  select 'invalid_commission_basis_or_amount', count(*)::bigint
  from public.staff_commission_ledger c
  where c.commission_amount < 0
     or c.basis_amount < 0
     or c.commission_amount > c.basis_amount
     or (c.gross_basis_amount is not null and c.discount_amount is not null
         and c.gross_basis_amount - c.discount_amount <> c.basis_amount)

  union all
  select 'invalid_appointment_discount_snapshot', count(*)::bigint
  from public.appointment_discounts d
  join public.appointments a on a.id = d.appointment_id and a.salon_id = d.salon_id
  where d.gross_price - d.discount_amount <> d.net_price
     or a.price <> d.net_price

  union all
  select 'cash_entries_invalid_amount', count(*)::bigint
  from public.cash_drawer_entries e
  where e.amount <= 0

  union all
  select 'closed_drawer_variance_mismatch', count(*)::bigint
  from public.cash_drawer_sessions s
  where s.closed_at is not null
    and (s.expected_closing is null or s.counted_closing is null
         or s.variance is distinct from s.counted_closing - s.expected_closing)

  union all
  select 'daily_cash_reconciliation_formula_mismatch', count(*)::bigint
  from public.cash_day_reconciliations r
  where r.expected_closing is distinct from r.opening_float + r.collections - r.expenses - r.refunds
     or r.variance is distinct from r.counted_closing - r.expected_closing
)
select check_name, failures,
       case when failures = 0 then 'PASS' else 'REVIEW' end as status
from checks
order by check_name;
