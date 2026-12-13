-- 0019: manager staff mutations are restricted to assigned branches.
begin;
create or replace function public.manage_staff_for_salon(
 p_actor uuid,p_salon uuid,p_staff uuid,p_active boolean,p_services uuid[],p_hours jsonb
) returns void language plpgsql security definer set search_path=public as $function$
declare h jsonb; wd integer; st time; en time; seen integer[]:='{}'; v_branch uuid; v_actor_role text;
begin
 select role into v_actor_role from public.salon_memberships where user_id=p_actor and salon_id=p_salon and active;
 if coalesce(v_actor_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 select branch_id into v_branch from public.staff_profiles where salon_id=p_salon and user_id=p_staff for update;
 if not found then raise exception 'not_found'; end if;
 if v_actor_role='manager' and not exists(
   select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=v_branch and active
 ) then raise exception 'forbidden'; end if;
 if exists(select 1 from unnest(coalesce(p_services,'{}'::uuid[])) s
   where not exists(select 1 from public.salon_services x where x.id=s and x.salon_id=p_salon
     and x.deleted_at is null and (x.branch_id is null or x.branch_id=v_branch))) then raise exception 'unknown_service'; end if;
 for h in select * from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) loop
   wd:=(h->>'weekday')::integer; st:=(h->>'start')::time; en:=(h->>'end')::time;
   if wd<0 or wd>6 or en<=st or wd=any(seen) then raise exception 'invalid_hours'; end if;
   seen:=seen||wd;
 end loop;
 update public.staff_profiles set active=p_active where salon_id=p_salon and user_id=p_staff;
 delete from public.staff_services where salon_id=p_salon and staff_id=p_staff;
 insert into public.staff_services(salon_id,staff_id,service_id) select p_salon,p_staff,s from unnest(coalesce(p_services,'{}'::uuid[])) s;
 delete from public.staff_hours where salon_id=p_salon and staff_id=p_staff;
 insert into public.staff_hours(salon_id,branch_id,staff_id,weekday,start_time,end_time)
   select p_salon,v_branch,p_staff,(e->>'weekday')::integer,(e->>'start')::time,(e->>'end')::time
   from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) e;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'staff.update','staff',p_staff::text,
   jsonb_build_object('active',p_active,'services',coalesce(array_length(p_services,1),0),'hours',coalesce(jsonb_array_length(p_hours),0),'branch_id',v_branch));
end;
$function$;
revoke all on function public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb) from public,anon,authenticated;
grant execute on function public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb) to service_role;
commit;
