-- 0049: atomic reward redemption approval, fulfilment and point refunds.
begin;
create or replace function public.review_customer_reward_redemption_for_salon(
 p_actor uuid,p_salon uuid,p_redemption uuid,p_action text,p_reason text default null
) returns text language plpgsql security definer set search_path=public as $$
declare v_role text;r public.customer_reward_redemptions%rowtype;v_tx uuid;v_status text;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden';end if;
 select * into r from public.customer_reward_redemptions where id=p_redemption and salon_id=p_salon for update;
 if not found then raise exception 'not_found';end if;
 if v_role='manager' and (r.branch_id is null or not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=r.branch_id and active)) then raise exception 'forbidden';end if;
 if p_action='approve' then
  if r.status<>'requested' then raise exception 'invalid_transition';end if;
  v_status:='approved';
  update public.customer_reward_redemptions set status=v_status,approved_by=p_actor,updated_at=now() where id=r.id;
 elsif p_action='redeem' then
  if r.status<>'approved' then raise exception 'invalid_transition';end if;
  v_status:='redeemed';
  update public.customer_reward_redemptions set status=v_status,redeemed_by=p_actor,redeemed_at=now(),updated_at=now() where id=r.id;
 elsif p_action='reject' then
  if r.status<>'requested' then raise exception 'invalid_transition';end if;
  v_status:='rejected';
  update public.customer_reward_redemptions set status=v_status,updated_at=now() where id=r.id;
  insert into public.customer_loyalty_transactions(salon_id,customer_id,points,source,reference_id,description,created_by)
  values(p_salon,r.customer_id,r.points_debited,'admin_adjustment',r.id,'Points returned for rejected reward redemption',p_actor)
  on conflict(salon_id,customer_id,source,reference_id) do nothing returning id into v_tx;
  if v_tx is not null then
   insert into public.customer_loyalty_accounts(salon_id,customer_id,points_balance,lifetime_points,updated_at)
   values(p_salon,r.customer_id,r.points_debited,0,now())
   on conflict(salon_id,customer_id) do update set points_balance=customer_loyalty_accounts.points_balance+excluded.points_balance,updated_at=now();
  end if;
 else raise exception 'invalid_action';end if;
 insert into public.notifications(user_id,salon_id,title,body)
 values(r.customer_id,p_salon,'Reward redemption updated',
  case when v_status='approved' then 'Your reward request was approved. Present your code at the selected branch.'
       when v_status='redeemed' then 'Your reward has been marked as collected.'
       else 'Your reward request was declined and points were returned.' end);
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'reward_redemption.'||v_status,'customer_reward_redemption',r.id::text,jsonb_build_object('reason',p_reason,'branch_id',r.branch_id));
 return v_status;
end $$;
revoke all on function public.review_customer_reward_redemption_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_customer_reward_redemption_for_salon(uuid,uuid,uuid,text,text) to service_role;
commit;