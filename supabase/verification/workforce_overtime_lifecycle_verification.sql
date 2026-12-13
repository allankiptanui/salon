-- Verify scheduled shift auto-clockout and the separate overtime lifecycle.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'pg_cron is not enabled';
  end if;

  if not exists (
    select 1 from cron.job
     where jobname = 'lilland-scheduled-shift-auto-clockout'
       and active
       and schedule = '* * * * *'
  ) then
    raise exception 'scheduled shift auto-clockout cron job is missing or inactive';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'staff_overtime_requests'
       and column_name = 'overtime_started_at'
  ) or not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'staff_overtime_requests'
       and column_name = 'overtime_ended_at'
  ) or not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'staff_overtime_requests'
       and column_name = 'approved_at'
  ) then
    raise exception 'overtime lifecycle timestamp columns are missing';
  end if;

  if not has_function_privilege('service_role', 'public.finish_staff_overtime_for_salon(uuid,uuid,uuid)', 'EXECUTE') then
    raise exception 'service_role cannot execute the overtime finish RPC';
  end if;

  if has_function_privilege('authenticated', 'public.finish_staff_overtime_for_salon(uuid,uuid,uuid)', 'EXECUTE') then
    raise exception 'authenticated users must not directly execute the privileged overtime finish RPC';
  end if;

  if has_function_privilege('authenticated', 'public.auto_clock_out_scheduled_staff_shifts()', 'EXECUTE') then
    raise exception 'authenticated users must not execute the scheduler RPC';
  end if;
end;
$$;

select
  j.jobname,
  j.schedule,
  j.active,
  (select d.status
     from cron.job_run_details d
    where d.jobid = j.jobid
    order by d.start_time desc
    limit 1) as latest_run_status
from cron.job j
where j.jobname = 'lilland-scheduled-shift-auto-clockout';
