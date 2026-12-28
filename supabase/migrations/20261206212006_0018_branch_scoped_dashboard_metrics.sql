begin;
create or replace function public.dashboard_metrics_for_salon(
 p_actor uuid,p_salon uuid,p_now timestamptz default now()
) returns jsonb language plpgsql stable security definer set search_path=public as $function$
declare
 tz constant text:='Africa/Nairobi';
 today_start timestamptz:=date_trunc('day',p_now at time zone tz) at time zone tz;
 month_start timestamptz:=date_trunc('month',p_now at time zone tz) at time zone tz;
 next_month_start timestamptz:=(date_trunc('month',p_now at time zone tz)+interval '1 month') at time zone tz;
 prev_start timestamptz:=(date_trunc('month',p_now at time zone tz)-interval '1 month') at time zone tz;
 v_role text;
 v_branch_ids uuid[];
 v_all_branches boolean:=false;
begin
 select role into v_role from public.salon_memberships
 where user_id=p_actor and salon_id=p_salon and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 if v_role in ('owner','admin') then
   v_all_branches:=true;
 else
   select coalesce(array_agg(branch_id),'{}'::uuid[]) into v_branch_ids
   from public.salon_branch_assignments
   where salon_id=p_salon and user_id=p_actor and active;
 end if;
 return jsonb_build_object(
  'today',(select count(*) from public.appointments a where a.salon_id=p_salon
    and (v_all_branches or a.branch_id=any(v_branch_ids))
    and a.starts_at>=today_start and a.starts_at<today_start+interval '1 day'
    and a.status in ('pending','confirmed','completed')),
  'pending',(select count(*) from public.appointments a where a.salon_id=p_salon
    and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.status='pending' and a.starts_at>=p_now),
  'month',jsonb_build_object(
    'bookings',(select count(*) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids))
      and a.starts_at>=month_start and a.starts_at<next_month_start and a.created_at<next_month_start and a.status<>'cancelled'),
    'completed',(select count(*) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.starts_at>=month_start and a.starts_at<=p_now and a.status='completed'),
    'revenue',(select coalesce(sum(a.price),0) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.starts_at>=month_start and a.starts_at<=p_now and a.status='completed'),
    'no_shows',(select count(*) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.starts_at>=month_start and a.starts_at<=p_now and a.status='no_show'),
    'cancelled',(select count(*) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.created_at>=month_start and a.created_at<next_month_start and a.status='cancelled')),
  'prev_month',jsonb_build_object(
    'completed',(select count(*) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.starts_at>=prev_start and a.starts_at<month_start and a.status='completed'),
    'revenue',(select coalesce(sum(a.price),0) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.starts_at>=prev_start and a.starts_at<month_start and a.status='completed')),
  'customers',jsonb_build_object(
    'total',(select count(distinct a.customer_id) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids))),
    'new_month',(select count(distinct a.customer_id) from public.appointments a join public.profiles p on p.id=a.customer_id
      where a.salon_id=p_salon and (v_all_branches or a.branch_id=any(v_branch_ids))
      and p.created_at>=month_start and p.created_at<next_month_start),
    'active_90d',(select count(distinct a.customer_id) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.status in ('pending','confirmed','completed') and a.starts_at>=p_now-interval '90 days'),
    'with_completed',(select count(distinct a.customer_id) from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids)) and a.status='completed'),
    'repeat',(select count(*) from (select a.customer_id from public.appointments a
      where a.salon_id=p_salon and (v_all_branches or a.branch_id=any(v_branch_ids))
      and a.status='completed' group by a.customer_id having count(*)>=2) x)),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',dd::text,'bookings',coalesce(b.n,0),'revenue',coalesce(b.rev,0)) order by dd),'[]'::jsonb)
    from (select ((p_now at time zone tz)::date-i) dd from generate_series(0,13) i) days
    left join lateral (select count(*) filter(where a.status<>'cancelled') n,
      coalesce(sum(a.price) filter(where a.status='completed'),0) rev
      from public.appointments a where a.salon_id=p_salon
      and (v_all_branches or a.branch_id=any(v_branch_ids))
      and (a.starts_at at time zone tz)::date=days.dd) b on true),
  'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',sp.user_id,'name',pr.full_name,'active',sp.active,
      'completed',coalesce(m.completed,0),'revenue',coalesce(m.revenue,0),'no_shows',coalesce(m.no_shows,0)) order by coalesce(m.revenue,0) desc),'[]'::jsonb)
    from public.staff_profiles sp join public.profiles pr on pr.id=sp.user_id
    left join lateral (select count(*) filter(where a.status='completed') completed,
      coalesce(sum(a.price) filter(where a.status='completed'),0) revenue,
      count(*) filter(where a.status='no_show') no_shows from public.appointments a
      where a.salon_id=p_salon and a.staff_id=sp.user_id
      and (v_all_branches or a.branch_id=any(v_branch_ids))
      and a.starts_at>=month_start and a.starts_at<=p_now) m on true
    where sp.salon_id=p_salon and (v_all_branches or sp.branch_id=any(v_branch_ids)))
 );
end;
$function$;
revoke all on function public.dashboard_metrics_for_salon(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.dashboard_metrics_for_salon(uuid,uuid,timestamptz) to service_role;
commit;