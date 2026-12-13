-- 0044: close null-role authorization gap in rescheduling RPC.
begin;
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.reschedule_appointment_for_salon(uuid,uuid,uuid,timestamp with time zone,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,'elsif v_role not in (''owner'',''admin'') then raise exception ''forbidden'';end if;',
  'elsif coalesce(v_role,'''') not in (''owner'',''admin'') then raise exception ''forbidden'';end if;');
 execute v_def;
end $$;
commit;