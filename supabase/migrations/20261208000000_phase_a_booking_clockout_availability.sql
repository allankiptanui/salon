-- Phase A: enforce branch service scope, scheduled hours and actual stylist clock-out.
-- Applied directly to the connected salon database on 2026-12-08.
begin;

do $phase_a$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.get_slots_for_salon(uuid,uuid,uuid,uuid,date)'::regprocedure);
  if position('staff_time_entries' in v_def)=0 then
  v_old := $old$(p_date+h.end_time) at time zone 'Africa/Nairobi' as e$old$;
  v_new := $new$least(
      (p_date+h.end_time) at time zone 'Africa/Nairobi',
      coalesce((
        select case when latest.clock_out_at is null
          then (p_date+h.end_time) at time zone 'Africa/Nairobi'
          else least(latest.clock_out_at,(p_date+h.end_time) at time zone 'Africa/Nairobi')
        end
        from (
          select t.clock_out_at
          from public.staff_time_entries t
          where t.salon_id=h.salon_id and t.branch_id=h.branch_id and t.staff_id=h.staff_id
            and (t.clock_in_at at time zone 'Africa/Nairobi')::date=p_date
          order by t.clock_in_at desc
          limit 1
        ) latest
      ),(p_date+h.end_time) at time zone 'Africa/Nairobi')
    ) as e$new$;
  if position(v_old in v_def)=0 then raise exception 'Phase A: slot function scheduled-end anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;
  end if;

  v_def := pg_get_functiondef('public.book_walk_in_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text,text)'::regprocedure);
  if position('branch_id is null' in v_def)=0 then
    v_old := 'where id=p_service and salon_id=p_salon and branch_id=p_branch and active and deleted_at is null;';
    v_new := 'where id=p_service and salon_id=p_salon and (branch_id=p_branch or branch_id is null) and active and deleted_at is null;';
    if position(v_old in v_def)=0 then raise exception 'Phase A: walk-in service branch filter not found'; end if;
    v_def := replace(v_def,v_old,v_new);
  end if;

  if position('staff_time_off_requests' in v_def)=0 or position('clock_out_at' in v_def)=0 then
  v_old := $old$ if exists(
   select 1 from public.appointments a where a.salon_id=p_salon and a.branch_id=p_branch
     and a.staff_id=p_staff and a.status in ('pending','confirmed','arrived','waiting','in_service')
     and tstzrange(a.starts_at,a.ends_at)&&tstzrange(p_start,p_start+make_interval(mins=>v_service.duration_min))
 ) then raise exception 'slot_unavailable'; end if;$old$;
  v_new := $new$ if exists(
   select 1 from public.staff_time_entries t
   where t.salon_id=p_salon and t.branch_id=p_branch and t.staff_id=p_staff
     and (t.clock_in_at at time zone 'Africa/Nairobi')::date=(p_start at time zone 'Africa/Nairobi')::date
     and t.clock_in_at=(select max(t2.clock_in_at) from public.staff_time_entries t2
       where t2.salon_id=p_salon and t2.branch_id=p_branch and t2.staff_id=p_staff
         and (t2.clock_in_at at time zone 'Africa/Nairobi')::date=(p_start at time zone 'Africa/Nairobi')::date)
     and t.clock_out_at is not null
     and p_start+make_interval(mins=>v_service.duration_min)>t.clock_out_at
 ) then raise exception 'stylist_off_shift'; end if;
 if exists(
   select 1 from public.staff_time_off_requests r
   where r.salon_id=p_salon and r.branch_id=p_branch and r.staff_id=p_staff
     and r.status='approved'
     and tstzrange(r.start_at,r.end_at,'[)')&&tstzrange(p_start,p_start+make_interval(mins=>v_service.duration_min),'[)')
 ) then raise exception 'stylist_unavailable'; end if;
 if exists(
   select 1 from public.appointments a where a.salon_id=p_salon and a.branch_id=p_branch
     and a.staff_id=p_staff and a.status in ('pending','confirmed','arrived','waiting','in_service')
     and tstzrange(a.starts_at,a.ends_at)&&tstzrange(p_start,p_start+make_interval(mins=>v_service.duration_min))
 ) then raise exception 'slot_unavailable'; end if;$new$;
  if position(v_old in v_def)=0 then raise exception 'Phase A: walk-in overlap guard anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);
  end if;
  execute v_def;
end
$phase_a$;

commit;
