-- 0052: harden reactivation RPC against null-role actors.
begin;
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.manager_reactivate_appointment_for_salon(uuid,uuid,uuid,timestamp with time zone,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,'if v_role not in (''manager'',''admin'',''owner'') then raise exception ''forbidden''; end if;',
  'if coalesce(v_role,'''') not in (''manager'',''admin'',''owner'') then raise exception ''forbidden''; end if;');
 execute v_def;
end $$;
commit;