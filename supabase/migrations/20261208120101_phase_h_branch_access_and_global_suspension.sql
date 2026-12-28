begin;

alter table public.profiles
  add column if not exists global_suspension_reason text,
  add column if not exists global_suspended_by uuid references public.profiles(id);

-- A manager's staff suspension is branch-level; it must not disable the person's
-- salon membership or unrelated account access.
create or replace function public.set_manager_staff_active(
 p_actor uuid,p_salon uuid,p_staff uuid,p_active boolean,p_reason text
) returns void language plpgsql security definer set search_path=public as $$
declare v_branch uuid;
begin
 if not exists(select 1 from public.salon_memberships where salon_id=p_salon and user_id=p_actor and role='manager' and active) then raise exception 'forbidden'; end if;
 select sp.branch_id into v_branch from public.staff_profiles sp
 join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
 where sp.salon_id=p_salon and sp.user_id=p_staff and sm.role='staff' and sm.active
 for update of sp,sm;
 if not found then raise exception 'not_found'; end if;
 if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=v_branch and active) then raise exception 'forbidden'; end if;
 if p_reason is null or length(trim(p_reason))<5 or length(p_reason)>1000 then raise exception 'invalid_reason'; end if;
 if not p_active and exists(select 1 from public.appointments where salon_id=p_salon and staff_id=p_staff and branch_id=v_branch and status in ('pending','confirmed') and starts_at>now()) then raise exception 'has_future_appointments'; end if;
 update public.staff_profiles set active=p_active where salon_id=p_salon and user_id=p_staff and branch_id=v_branch;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_active then 'staff.branch_access_restored' else 'staff.branch_access_deactivated' end,
  'staff',p_staff::text,jsonb_build_object('branch_id',v_branch,'reason',trim(p_reason),'scope','branch'));
end;
$$;
revoke all on function public.set_manager_staff_active(uuid,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.set_manager_staff_active(uuid,uuid,uuid,boolean,text) to service_role;

commit;
