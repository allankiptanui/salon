-- Branch-aware weekly schedules for receptionists and managers.
-- Stylist schedules remain in staff_hours to preserve booking availability behavior.
begin;

create extension if not exists btree_gist;

create table if not exists public.workforce_schedules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  assigned_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workforce_schedules_valid_range check (end_time > start_time),
  constraint workforce_schedules_branch_fk foreign key (branch_id, salon_id)
    references public.salon_branches(id, salon_id) on delete cascade
);

create index if not exists workforce_schedules_user_weekday_idx
  on public.workforce_schedules(salon_id, user_id, weekday, start_time);
create index if not exists workforce_schedules_branch_weekday_idx
  on public.workforce_schedules(salon_id, branch_id, weekday, start_time);

alter table public.workforce_schedules enable row level security;
revoke all on public.workforce_schedules from anon, authenticated;
grant select, insert, update, delete on public.workforce_schedules to service_role;

-- Prevent overlapping shifts for one person, including shifts assigned at different branches.
alter table public.workforce_schedules
  add constraint workforce_schedules_no_overlap
  exclude using gist (
    salon_id with =,
    user_id with =,
    weekday with =,
    tsrange((date '2000-01-01' + start_time), (date '2000-01-01' + end_time), '[)') with &&
  );

create or replace function public.auto_clock_out_scheduled_staff_shifts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry record;
  v_scheduled_end timestamptz;
  v_break_started timestamptz;
  v_break_minutes integer;
  v_closed integer := 0;
begin
  for v_entry in
    select e.id, e.salon_id, e.branch_id, e.staff_id, e.clock_in_at,
           e.break_started_at, e.break_minutes, schedule.end_time, m.role
      from public.staff_time_entries e
      join public.salon_memberships m
        on m.salon_id = e.salon_id and m.user_id = e.staff_id and m.active
      join lateral (
        select coalesce(
          (select ws.end_time
             from public.workforce_schedules ws
            where ws.salon_id = e.salon_id
              and ws.user_id = e.staff_id
              and ws.branch_id = e.branch_id
              and ws.weekday = extract(dow from (e.clock_in_at at time zone 'Africa/Nairobi'))::integer
            order by ws.end_time
            limit 1),
          (select sh.end_time
             from public.staff_hours sh
            where sh.salon_id = e.salon_id
              and sh.staff_id = e.staff_id
              and sh.branch_id = e.branch_id
              and sh.weekday = extract(dow from (e.clock_in_at at time zone 'Africa/Nairobi'))::integer
            order by sh.end_time
            limit 1)
        ) as end_time
      ) schedule on schedule.end_time is not null
     where e.clock_out_at is null
     order by e.clock_in_at
     for update of e
  loop
    v_scheduled_end := ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + v_entry.end_time)
      at time zone 'Africa/Nairobi';

    if v_scheduled_end <= now() and v_scheduled_end > v_entry.clock_in_at then
      v_break_started := null;
      update public.staff_time_breaks
         set ended_at = v_scheduled_end
       where time_entry_id = v_entry.id and ended_at is null
      returning started_at into v_break_started;

      if v_break_started is null then v_break_started := v_entry.break_started_at; end if;
      v_break_minutes := case when v_break_started is null then 0
        else greatest(0, floor(extract(epoch from (v_scheduled_end - v_break_started)) / 60)::integer) end;

      update public.staff_time_entries
         set clock_out_at = v_scheduled_end,
             break_minutes = break_minutes + v_break_minutes,
             break_started_at = null
       where id = v_entry.id and clock_out_at is null;

      insert into public.notifications(user_id, salon_id, title, body)
      values (v_entry.staff_id, v_entry.salon_id, 'Scheduled shift completed',
        'Your shift was automatically closed at the scheduled end time. Submit an overtime request from Workforce if additional work is required.');

      insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
      values (v_entry.staff_id, v_entry.salon_id, 'workforce.scheduled_clock_out',
        'staff_time_entry', v_entry.id::text,
        jsonb_build_object('workforce_role', v_entry.role, 'branch_id', v_entry.branch_id,
          'scheduled_end_at', v_scheduled_end, 'automatic', true));

      v_closed := v_closed + 1;
    end if;
  end loop;
  return v_closed;
end;
$$;

revoke all on function public.auto_clock_out_scheduled_staff_shifts() from public, anon, authenticated;
grant execute on function public.auto_clock_out_scheduled_staff_shifts() to postgres, service_role;

commit;
