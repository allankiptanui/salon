begin;

create or replace function public.guard_one_workforce_clock_in_per_scheduled_day()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift_date date;
  v_lock_key bigint;
begin
  -- Self-service clock-ins are tied to one recurring scheduled shift per branch/day.
  -- Manager/reception corrections remain available through their audited correction workflow.
  if new.recorded_by is distinct from new.staff_id then
    return new;
  end if;

  v_shift_date := (new.clock_in_at at time zone 'Africa/Nairobi')::date;
  v_lock_key := hashtextextended(
    new.salon_id::text || ':' || new.staff_id::text || ':' ||
    new.branch_id::text || ':' || v_shift_date::text, 0
  );
  perform pg_advisory_xact_lock(v_lock_key);

  if exists (
    select 1
      from public.staff_time_entries e
     where e.salon_id = new.salon_id
       and e.staff_id = new.staff_id
       and e.branch_id = new.branch_id
       and (e.clock_in_at at time zone 'Africa/Nairobi')::date = v_shift_date
  ) then
    raise exception 'scheduled_shift_already_recorded';
  end if;
  return new;
end;
$$;

drop trigger if exists staff_time_entries_one_clock_in_per_scheduled_day
  on public.staff_time_entries;
create trigger staff_time_entries_one_clock_in_per_scheduled_day
before insert on public.staff_time_entries
for each row execute function public.guard_one_workforce_clock_in_per_scheduled_day();

revoke all on function public.guard_one_workforce_clock_in_per_scheduled_day() from public, anon, authenticated;

commit;