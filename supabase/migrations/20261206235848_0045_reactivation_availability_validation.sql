-- 0045: reactivation must pass the same service/staff schedule availability engine as a new booking.
begin;
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.manager_reactivate_appointment_for_salon(uuid,uuid,uuid,timestamp with time zone,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'if p_new_start<=now() then raise exception ''start_must_be_future''; end if;',
  'if p_new_start<=now() then raise exception ''start_must_be_future''; end if;
  if not exists(select 1 from public.get_slots_for_salon(p_salon,a.branch_id,a.service_id,a.staff_id,(p_new_start at time zone ''Africa/Nairobi'')::date) s where s.slot=p_new_start) then raise exception ''slot_unavailable''; end if;');
 execute v_def;
end $$;
commit;