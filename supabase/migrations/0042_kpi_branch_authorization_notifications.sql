-- 0042: tighten branch KPI authorization and notify stylists of appointment state changes.
begin;
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.dashboard_metrics_for_branch(uuid,uuid,uuid,timestamp with time zone)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'if v_role=''manager'' and not (p_branch=any(v_branch_ids)) then raise exception ''forbidden''; end if;',
  '');
 v_def:=replace(v_def,
  'where salon_id=p_salon and user_id=p_actor and active;'||E'\n end if;'||E'\n return jsonb_build_object(',
  'where salon_id=p_salon and user_id=p_actor and active;'||E'\n end if;'||E'\n if v_role=''manager'' and not (p_branch=any(v_branch_ids)) then raise exception ''forbidden''; end if;'||E'\n return jsonb_build_object(');
 execute v_def;
end $$;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.set_appointment_status_for_salon(uuid,uuid,uuid,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'values(a.customer_id,p_salon,''Appointment ''||replace(p_status,''_'','' ''),''Your appointment status is now ''||replace(p_status,''_'','' '')||''.'');',
  'values(a.customer_id,p_salon,''Appointment ''||replace(p_status,''_'','' ''),''Your appointment status is now ''||replace(p_status,''_'','' '')||''.'');'||E'\n insert into public.notifications(user_id,salon_id,title,body)'||E'\n select a.staff_id,p_salon,''Appointment updated'',''Appointment status is now ''||replace(p_status,''_'','' '')||''.'' where a.staff_id<>p_actor;');
 execute v_def;
end $$;
commit;