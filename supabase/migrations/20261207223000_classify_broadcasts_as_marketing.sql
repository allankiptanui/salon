-- Bulk salon broadcasts are optional marketing notices; in-app copies remain available to all selected recipients.
create or replace function public.broadcast_notification_for_salon(
  p_actor uuid,p_salon uuid,p_audience text,p_title text,p_body text
) returns integer language plpgsql security definer set search_path=public
as $broadcast$
declare n integer;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
  if p_audience not in ('customers','staff','managers','all') then raise exception 'invalid_audience'; end if;
  if length(trim(coalesce(p_title,'')))=0 or length(p_title)>80 or length(coalesce(p_body,''))>500 then raise exception 'invalid_message'; end if;
  insert into public.notifications(user_id,salon_id,title,body,event_class)
  select x.user_id,p_salon,trim(p_title),nullif(trim(coalesce(p_body,'')),'') ,'marketing'
  from (
    select customer_id user_id from public.salon_customers where salon_id=p_salon and active and p_audience in ('customers','all')
    union
    select user_id from public.salon_memberships
      where salon_id=p_salon and active
        and (p_audience='all' or (p_audience='staff' and role='staff')
          or (p_audience='managers' and role in ('manager','owner','admin')))
  ) x;
  get diagnostics n=row_count;
  insert into public.audit_logs(actor_id,salon_id,action,entity,meta)
  values(p_actor,p_salon,'broadcast.send','notification',jsonb_build_object('audience',p_audience,'recipients',n,'event_class','marketing'));
  return n;
end $broadcast$;
revoke all on function public.broadcast_notification_for_salon(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.broadcast_notification_for_salon(uuid,uuid,text,text,text) to service_role;
