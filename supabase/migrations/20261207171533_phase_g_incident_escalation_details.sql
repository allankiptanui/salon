begin;

alter table public.manager_requests
  add column if not exists incident_category text,
  add column if not exists incident_occurred_at timestamptz,
  add column if not exists resolution_summary text,
  add column if not exists resolved_at timestamptz,
  add column if not exists closed_by uuid references public.profiles(id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.manager_requests'::regclass
      and conname='manager_requests_incident_category_check'
  ) then
    alter table public.manager_requests
      add constraint manager_requests_incident_category_check
      check (incident_category is null or incident_category in (
        'customer_safety','staff_safety','property_damage','cash_discrepancy',
        'service_quality','data_privacy','system_outage','harassment',
        'security','other'
      ));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.manager_requests'::regclass
      and conname='manager_requests_resolution_summary_check'
  ) then
    alter table public.manager_requests
      add constraint manager_requests_resolution_summary_check
      check (resolution_summary is null or length(trim(resolution_summary)) between 1 and 3000);
  end if;
end $$;

create index if not exists manager_requests_incident_inbox_idx
  on public.manager_requests(salon_id, priority, created_at desc)
  where request_type='incident_escalation';

create index if not exists manager_requests_assigned_admin_idx
  on public.manager_requests(salon_id, assigned_admin_id, status)
  where request_type='incident_escalation';

alter table public.manager_requests enable row level security;
revoke all on public.manager_requests from anon, authenticated;

commit;