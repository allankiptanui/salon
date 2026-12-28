-- 0035: ensure customer cancellations create manager follow-ups and notify actual branch managers.
begin;
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.set_appointment_status_for_salon(uuid,uuid,uuid,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
   'if p_status=''cancelled'' and m_role in (''staff'',''customer'') then',
   'if p_status=''cancelled'' and (m_role=''staff'' or (is_customer and m_role is null)) then');
 v_def:=replace(v_def,
   '(select user_id from public.salon_branch_assignments where salon_id=p_salon and branch_id=a.branch_id and active order by created_at limit 1)',
   '(select sm.user_id from public.salon_memberships sm join public.salon_branch_assignments ba on ba.salon_id=sm.salon_id and ba.user_id=sm.user_id where sm.salon_id=p_salon and sm.active and sm.role=''manager'' and ba.branch_id=a.branch_id and ba.active order by ba.created_at limit 1)');
 v_def:=replace(v_def,
   'from public.salon_branch_assignments m where m.salon_id=p_salon and m.branch_id=a.branch_id and m.active;',
   'from public.salon_branch_assignments m join public.salon_memberships sm on sm.salon_id=m.salon_id and sm.user_id=m.user_id and sm.active and sm.role=''manager'' where m.salon_id=p_salon and m.branch_id=a.branch_id and m.active;');
 execute v_def;
end $$;
commit;