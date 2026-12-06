-- 0024: atomic primary-branch switching and owner approval for admin branch deactivation.
begin;
create or replace function public.set_primary_branch_for_salon(p_actor uuid,p_salon uuid,p_branch uuid)
returns void language plpgsql security definer set search_path=public as $function$
declare v_role text;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin') then raise exception 'forbidden'; end if;
 perform 1 from public.salon_branches where salon_id=p_salon and id=p_branch and active for update;
 if not found then raise exception 'not_found'; end if;
 update public.salon_branches set is_primary=false where salon_id=p_salon and is_primary and id<>p_branch;
 update public.salon_branches set is_primary=true where salon_id=p_salon and id=p_branch;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'branch.primary','salon_branch',p_branch::text,jsonb_build_object('branch_id',p_branch));
end;
$function$;

create or replace function public.decide_admin_approval(p_actor uuid,p_salon uuid,p_request uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path=public as $function$
declare v_actor_role text; r public.admin_approval_requests%rowtype; v_percent integer; v_hold integer; v_branch uuid;
begin
 select role into v_actor_role from public.salon_memberships where user_id=p_actor and salon_id=p_salon and active;
 if coalesce(v_actor_role,'')<>'owner' then raise exception 'authority_required'; end if;
 select * into r from public.admin_approval_requests where id=p_request and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if r.status<>'pending' then raise exception 'approval_not_pending'; end if;
 if r.requested_by=p_actor then raise exception 'cannot_self_approve'; end if;
 if p_approve then
   if r.action_type='financial_policy' then
     v_percent:=nullif(r.payload->>'deposit_percent','')::integer; v_hold:=nullif(r.payload->>'payment_hold_minutes','')::integer;
     if v_percent not between 1 and 100 or v_hold not between 1 and 60 then raise exception 'invalid_setting'; end if;
     insert into public.salon_settings(salon_id,key,value,updated_by) values(p_salon,'deposit_percent',v_percent::text,p_actor)
     on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
     insert into public.salon_settings(salon_id,key,value,updated_by) values(p_salon,'payment_hold_minutes',v_hold::text,p_actor)
     on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
   elsif r.action_type='branch_deactivation' and r.target_type='salon_branch' then
     v_branch:=r.target_id::uuid;
     if not exists(select 1 from public.salon_branches where id=v_branch and salon_id=p_salon and active and not is_primary for update) then raise exception 'not_found'; end if;
     if exists(select 1 from public.staff_profiles where salon_id=p_salon and branch_id=v_branch and active)
       or exists(select 1 from public.appointments where salon_id=p_salon and branch_id=v_branch and status in ('pending','confirmed') and starts_at>now())
       then raise exception 'branch_in_use'; end if;
     update public.salon_branches set active=false where id=v_branch and salon_id=p_salon;
     update public.salon_branch_assignments set active=false where salon_id=p_salon and branch_id=v_branch;
     insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
     values(p_actor,p_salon,'branch.deactivate','salon_branch',v_branch::text,jsonb_build_object('approval_request',r.id));
   else raise exception 'unsupported_approval_action'; end if;
 end if;
 update public.admin_approval_requests set status=case when p_approve then 'approved' else 'rejected' end,
   decided_by=p_actor,decided_at=now(),decision_note=nullif(trim(coalesce(p_note,'')),'')
 where id=p_request and salon_id=p_salon;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_approve then 'admin_approval.approve' else 'admin_approval.reject' end,
 'admin_approval_request',p_request::text,jsonb_build_object('action_type',r.action_type,'requested_by',r.requested_by,'note',p_note));
end;
$function$;
revoke all on function public.set_primary_branch_for_salon(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.set_primary_branch_for_salon(uuid,uuid,uuid) to service_role;
revoke all on function public.decide_admin_approval(uuid,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.decide_admin_approval(uuid,uuid,uuid,boolean,text) to service_role;
commit;
