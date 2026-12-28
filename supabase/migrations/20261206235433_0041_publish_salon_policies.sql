-- 0041: publish salon policy versions transactionally with notifications and audit.
begin;
create or replace function public.save_salon_policy_for_salon(
 p_actor uuid,p_salon uuid,p_policy_key text,p_title text,p_content text,p_publish boolean,p_effective_from timestamptz default now()
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare v_role text;v_version integer;v_id uuid;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin') then raise exception 'forbidden';end if;
 if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden';end if;
 if length(trim(coalesce(p_title,'')))<3 or length(coalesce(p_content,''))<20 then raise exception 'invalid_policy';end if;
 select coalesce(max(version),0)+1 into v_version from public.salon_policy_versions where salon_id=p_salon and policy_key=p_policy_key;
 if p_publish then
  update public.salon_policy_versions set status='retired'
   where salon_id=p_salon and policy_key=p_policy_key and status='published';
 end if;
 insert into public.salon_policy_versions(salon_id,policy_key,version,title,content,status,effective_from,created_by,published_by,published_at)
 values(p_salon,p_policy_key,v_version,trim(p_title),p_content,case when p_publish then 'published' else 'draft' end,
   case when p_publish then coalesce(p_effective_from,now()) else null end,p_actor,case when p_publish then p_actor else null end,case when p_publish then now() else null end)
 returning id into v_id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_publish then 'policy.published' else 'policy.draft_saved' end,'salon_policy',v_id::text,
   jsonb_build_object('policy_key',p_policy_key,'version',v_version,'title',p_title));
 if p_publish then
  insert into public.notifications(user_id,salon_id,title,body)
  select c.customer_id,p_salon,'Salon policy updated',trim(p_title)
  from public.salon_customers c where c.salon_id=p_salon and c.active;
 end if;
 return v_id;
end $$;
revoke all on function public.save_salon_policy_for_salon(uuid,uuid,text,text,text,boolean,timestamp with time zone) from public,anon,authenticated;
grant execute on function public.save_salon_policy_for_salon(uuid,uuid,text,text,text,boolean,timestamp with time zone) to service_role;
commit;