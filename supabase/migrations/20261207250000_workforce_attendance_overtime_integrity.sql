-- Keep attendance intervals mutually exclusive and keep overtime actuals in sync.
-- All timestamps are timestamptz; scheduled hours are interpreted in Africa/Nairobi.

create or replace function public.guard_staff_time_entry_overlap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.salon_id::text || ':' || new.staff_id::text, 0));
  if exists (
    select 1 from public.staff_time_entries e
    where e.salon_id = new.salon_id and e.staff_id = new.staff_id
      and e.id is distinct from new.id
      and tstzrange(e.clock_in_at, coalesce(e.clock_out_at, 'infinity'::timestamptz), '[)')
          && tstzrange(new.clock_in_at, coalesce(new.clock_out_at, 'infinity'::timestamptz), '[)')
  ) then raise exception 'attendance_overlap'; end if;
  return new;
end;
$$;

drop trigger if exists staff_time_entries_overlap_guard on public.staff_time_entries;
create trigger staff_time_entries_overlap_guard
before insert or update of salon_id, staff_id, clock_in_at, clock_out_at
on public.staff_time_entries for each row
execute function public.guard_staff_time_entry_overlap();

create or replace function public.reconcile_staff_overtime_actuals_for_entry(p_entry uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.staff_time_entries%rowtype;
  v_scheduled_end timestamptz;
  v_unpaid_break_minutes numeric := 0;
  v_actual_minutes integer;
begin
  select * into v_entry from public.staff_time_entries where id = p_entry for update;
  if not found then return; end if;

  if v_entry.clock_out_at is null then
    update public.staff_overtime_requests set actual_minutes = null
     where time_entry_id = v_entry.id and salon_id = v_entry.salon_id;
    return;
  end if;

  select ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + h.end_time)
           at time zone 'Africa/Nairobi'
    into v_scheduled_end
    from public.staff_hours h
   where h.salon_id = v_entry.salon_id and h.staff_id = v_entry.staff_id
     and h.weekday = extract(dow from (v_entry.clock_in_at at time zone 'Africa/Nairobi'))::integer
   order by (h.branch_id = v_entry.branch_id) desc nulls last
   limit 1;

  if v_scheduled_end is null then
    update public.staff_overtime_requests set actual_minutes = null
     where time_entry_id = v_entry.id and salon_id = v_entry.salon_id;
    return;
  end if;

  select coalesce(sum(greatest(0,
    extract(epoch from (least(b.ended_at, v_entry.clock_out_at)
      - greatest(b.started_at, v_scheduled_end))) / 60
  )), 0)
    into v_unpaid_break_minutes
    from public.staff_time_breaks b
   where b.time_entry_id = v_entry.id and b.ended_at is not null
     and b.started_at < v_entry.clock_out_at and b.ended_at > v_scheduled_end;

  v_actual_minutes := greatest(0, floor(
    extract(epoch from (v_entry.clock_out_at - v_scheduled_end)) / 60
      - v_unpaid_break_minutes
  )::integer);

  update public.staff_overtime_requests
     set actual_minutes = v_actual_minutes,
         status = case when status in ('pending','approved') and v_actual_minutes > requested_minutes
                       then 'needs_admin_approval' else status end,
         reviewed_by = case when status in ('pending','approved') and v_actual_minutes > requested_minutes
                            then null else reviewed_by end,
         reviewed_at = case when status in ('pending','approved') and v_actual_minutes > requested_minutes
                            then null else reviewed_at end,
         review_note = case when status in ('pending','approved') and v_actual_minutes > requested_minutes
                            then concat_ws(' ', nullif(review_note,''), 'Actual overtime exceeds the requested minutes; admin review required.')
                            else review_note end
   where time_entry_id = v_entry.id and salon_id = v_entry.salon_id;
end;
$$;

create or replace function public.trigger_reconcile_staff_overtime_from_entry()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  perform public.reconcile_staff_overtime_actuals_for_entry(new.id);
  return new;
end;
$$;

drop trigger if exists staff_time_entries_overtime_reconcile on public.staff_time_entries;
create trigger staff_time_entries_overtime_reconcile
after insert or update of clock_in_at, clock_out_at, branch_id
on public.staff_time_entries for each row
execute function public.trigger_reconcile_staff_overtime_from_entry();

create or replace function public.trigger_reconcile_staff_overtime_from_break()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_entry uuid;
begin
  if tg_op = 'DELETE' then v_entry := old.time_entry_id;
  else v_entry := new.time_entry_id;
  end if;
  perform public.reconcile_staff_overtime_actuals_for_entry(v_entry);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists staff_time_breaks_overtime_reconcile on public.staff_time_breaks;
create trigger staff_time_breaks_overtime_reconcile
after insert or update of started_at, ended_at or delete
on public.staff_time_breaks for each row
execute function public.trigger_reconcile_staff_overtime_from_break();

revoke all on function public.guard_staff_time_entry_overlap() from public, anon, authenticated;
revoke all on function public.reconcile_staff_overtime_actuals_for_entry(uuid) from public, anon, authenticated;
revoke all on function public.trigger_reconcile_staff_overtime_from_entry() from public, anon, authenticated;
revoke all on function public.trigger_reconcile_staff_overtime_from_break() from public, anon, authenticated;
grant execute on function public.reconcile_staff_overtime_actuals_for_entry(uuid) to service_role;
