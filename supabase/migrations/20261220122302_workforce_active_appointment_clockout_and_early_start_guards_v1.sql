CREATE OR REPLACE FUNCTION public.auto_clock_out_scheduled_staff_shifts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_entry record;
  v_scheduled_end timestamptz;
  v_clock_out_at timestamptz;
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
              and ws.start_time <= (e.clock_in_at at time zone 'Africa/Nairobi')::time
              and ws.end_time > (e.clock_in_at at time zone 'Africa/Nairobi')::time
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
      if exists (
        select 1
        from public.appointments a
        where a.salon_id = v_entry.salon_id
          and a.branch_id = v_entry.branch_id
          and a.staff_id = v_entry.staff_id
          and (
            (a.status = 'in_service' and a.service_ended_at is null)
            or (a.service_started_at is not null and a.service_ended_at is null)
            or (a.status = 'confirmed' and a.starts_at <= now() and a.ends_at > now())
          )
      ) then
        continue;
      end if;

      select greatest(
        v_scheduled_end,
        coalesce(max(coalesce(a.service_ended_at, a.ends_at)), v_scheduled_end)
      )
      into v_clock_out_at
      from public.appointments a
      where a.salon_id = v_entry.salon_id
        and a.branch_id = v_entry.branch_id
        and a.staff_id = v_entry.staff_id
        and a.starts_at <= now()
        and coalesce(a.service_ended_at, a.ends_at) > v_scheduled_end
        and coalesce(a.service_ended_at, a.ends_at) <= now()
        and a.status in ('completed', 'no_show', 'confirmed');

      v_break_started := null;
      update public.staff_time_breaks
         set ended_at = v_clock_out_at
       where time_entry_id = v_entry.id and ended_at is null
      returning started_at into v_break_started;

      if v_break_started is null then v_break_started := v_entry.break_started_at; end if;
      v_break_minutes := case when v_break_started is null then 0
        else greatest(0, floor(extract(epoch from (v_clock_out_at - v_break_started)) / 60)::integer) end;

      update public.staff_time_entries
         set clock_out_at = v_clock_out_at,
             break_minutes = break_minutes + v_break_minutes,
             break_started_at = null
       where id = v_entry.id and clock_out_at is null;

      insert into public.notifications(user_id, salon_id, title, body)
      values (v_entry.staff_id, v_entry.salon_id, 'Scheduled shift completed',
        'Your shift was automatically closed at the scheduled end or the end of an active appointment, whichever was later. Submit an overtime request if additional work requires approval.');

      insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
      values (v_entry.staff_id, v_entry.salon_id, 'workforce.scheduled_clock_out',
        'staff_time_entry', v_entry.id::text,
        jsonb_build_object('workforce_role', v_entry.role, 'branch_id', v_entry.branch_id,
          'scheduled_end_at', v_scheduled_end, 'clock_out_at', v_clock_out_at,
          'overtime_minutes', greatest(0, floor(extract(epoch from (v_clock_out_at - v_scheduled_end)) / 60)::integer),
          'automatic', true));

      v_closed := v_closed + 1;
    end if;
  end loop;
  return v_closed;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.transition_approved_staff_early_starts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request public.staff_early_start_requests%rowtype;
  v_entry uuid;
  v_count integer := 0;
begin
  for v_request in
    select * from public.staff_early_start_requests
     where status = 'approved' and transitioned_at is null
       and scheduled_start_at <= now()
     order by scheduled_start_at
     for update skip locked
  loop
    perform 1
    from public.profiles p
    join public.salon_memberships m
      on m.salon_id = v_request.salon_id and m.user_id = p.id
    join public.staff_profiles sp
      on sp.salon_id = v_request.salon_id and sp.user_id = p.id
    join public.salon_branches b
      on b.id = v_request.branch_id and b.salon_id = v_request.salon_id
    where p.id = v_request.staff_id
      and p.suspended_at is null
      and p.deleted_at is null
      and m.active
      and m.role = 'staff'
      and sp.active
      and sp.branch_id = v_request.branch_id
      and b.active
    for share of p, m, sp, b;

    if not found then
      update public.staff_early_start_requests
         set status = 'needs_review',
             review_note = 'Staff profile, membership or branch is no longer active at transition time.',
             actual_minutes = greatest(0,
               floor(extract(epoch from (scheduled_start_at - early_started_at))/60)::integer)
       where id = v_request.id;
      insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
      values (v_request.staff_id, v_request.salon_id, 'workforce.early_start_transition_blocked',
        'staff_early_start_request', v_request.id::text,
        jsonb_build_object('branch_id', v_request.branch_id, 'reason', 'staff_or_branch_inactive'));
      continue;
    end if;

    if exists (
      select 1 from public.staff_time_entries
       where salon_id = v_request.salon_id and staff_id = v_request.staff_id
         and clock_out_at is null
    ) then
      update public.staff_early_start_requests
         set status = 'needs_review',
             review_note = 'Another shift is already open at transition time.',
             actual_minutes = greatest(0,
               floor(extract(epoch from (scheduled_start_at - early_started_at))/60)::integer)
       where id = v_request.id;
      insert into public.notifications(user_id, salon_id, title, body)
      values (v_request.staff_id, v_request.salon_id, 'Early-start transition needs review',
        'Your scheduled shift could not be opened automatically because another shift is already open. Reception must review your attendance.');
      insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
      values (v_request.staff_id, v_request.salon_id, 'workforce.early_start_transition_blocked',
        'staff_early_start_request', v_request.id::text,
        jsonb_build_object('branch_id', v_request.branch_id, 'reason', 'shift_already_open'));
      continue;
    end if;

    insert into public.staff_time_entries(
      salon_id, branch_id, staff_id, clock_in_at, recorded_by
    ) values (
      v_request.salon_id, v_request.branch_id, v_request.staff_id,
      v_request.scheduled_start_at, v_request.staff_id
    ) returning id into v_entry;

    update public.staff_early_start_requests
       set status = 'transitioned',
           transitioned_at = now(),
           actual_minutes = greatest(0,
             floor(extract(epoch from (scheduled_start_at - early_started_at))/60)::integer),
           time_entry_id = v_entry
     where id = v_request.id;

    insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
    values (v_request.staff_id, v_request.salon_id, 'workforce.early_start_transitioned',
      'staff_early_start_request', v_request.id::text,
      jsonb_build_object('branch_id', v_request.branch_id, 'time_entry_id', v_entry,
        'early_started_at', v_request.early_started_at,
        'scheduled_start_at', v_request.scheduled_start_at,
        'early_overtime_minutes', greatest(0,
          floor(extract(epoch from (v_request.scheduled_start_at - v_request.early_started_at))/60)::integer)));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$

