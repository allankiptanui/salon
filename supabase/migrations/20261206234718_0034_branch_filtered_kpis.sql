-- 0034: branch-specific KPI function so admin/manager filters scope every metric.
begin;
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.dashboard_metrics_for_salon(uuid,uuid,timestamp with time zone)'::regprocedure) into v_def;
  v_def:=replace(v_def,
    'public.dashboard_metrics_for_salon(p_actor uuid, p_salon uuid, p_now timestamp with time zone DEFAULT now())',
    'public.dashboard_metrics_for_branch(p_actor uuid, p_salon uuid, p_branch uuid, p_now timestamp with time zone DEFAULT now())');
  v_def:=replace(v_def,'(v_all_branches or a.branch_id=any(v_branch_ids))','a.branch_id=p_branch');
  v_def:=replace(v_def,'(v_all_branches or sp.branch_id=any(v_branch_ids))','sp.branch_id=p_branch');
  v_def:=replace(v_def,
    ' if coalesce(v_role,'''') not in (''owner'',''admin'',''manager'') then raise exception ''forbidden''; end if;',
    ' if coalesce(v_role,'''') not in (''owner'',''admin'',''manager'') then raise exception ''forbidden''; end if;
  if not exists(select 1 from public.salon_branches b where b.salon_id=p_salon and b.id=p_branch and b.active) then raise exception ''not_found''; end if;
  if v_role=''manager'' and not (p_branch=any(v_branch_ids)) then raise exception ''forbidden''; end if;');
  execute v_def;
end $$;
revoke all on function public.dashboard_metrics_for_branch(uuid,uuid,uuid,timestamp with time zone) from public,anon,authenticated;
grant execute on function public.dashboard_metrics_for_branch(uuid,uuid,uuid,timestamp with time zone) to service_role;
commit;