
create or replace function private.get_independent_provider_bookings(
  p_provider_account_id uuid,
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_professional_profile_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_account_required'; end if;

  if not public.provider_account_has_access(p_provider_account_id) then
    raise exception 'forbidden';
  end if;
  if not exists (
    select 1 from public.provider_accounts pa
    where pa.id=p_provider_account_id and pa.provider_type='independent' and pa.status='active'
  ) then raise exception 'independent_provider_account_not_found'; end if;
  if p_status is not null and p_status not in ('pending','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'invalid_booking_status_filter';
  end if;
  if p_from is not null and p_to is not null and p_from >= p_to then
    raise exception 'invalid_booking_date_range';
  end if;
  if p_professional_profile_id is not null and not exists (
    select 1 from public.professional_profiles pp
    where pp.id=p_professional_profile_id and pp.provider_account_id=p_provider_account_id
  ) then raise exception 'professional_not_in_provider_account'; end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at, x.id),'[]'::jsonb)
  into v_result
  from (
    select
      a.id, a.professional_profile_id, pp.display_name as professional_name,
      a.independent_service_id, a.service_name_snapshot, a.starts_at, a.ends_at,
      a.status, a.price_minor, a.currency_code, a.notes, a.delivery_mode,
      a.location_label_snapshot, a.travel_fee_minor_snapshot,
      a.cancellation_reason, a.service_started_at, a.service_ended_at,
      a.created_at, a.updated_at,
      jsonb_build_object('id',c.id,'full_name',c.full_name) as customer
    from public.independent_appointments a
    join public.professional_profiles pp
      on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
    join public.profiles c on c.id=a.customer_id
    where a.provider_account_id=p_provider_account_id
      and (p_status is null or a.status=p_status)
      and (p_from is null or a.starts_at>=p_from)
      and (p_to is null or a.starts_at<p_to)
      and (p_professional_profile_id is null or a.professional_profile_id=p_professional_profile_id)
    order by a.starts_at, a.id
    limit least(greatest(coalesce(p_limit,50),1),100)
    offset greatest(coalesce(p_offset,0),0)
  ) x;
  return v_result;
end;
$$;

create or replace function public.get_independent_provider_bookings(
  p_provider_account_id uuid,
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_professional_profile_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.get_independent_provider_bookings(
    p_provider_account_id,p_status,p_from,p_to,
    p_professional_profile_id,p_limit,p_offset
  );
$$;

create or replace function private.get_my_independent_bookings(
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_customer_account_required'; end if;
  if p_status is not null and p_status not in ('pending','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'invalid_booking_status_filter';
  end if;
  if p_from is not null and p_to is not null and p_from >= p_to then
    raise exception 'invalid_booking_date_range';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at desc, x.id),'[]'::jsonb)
  into v_result
  from (
    select
      a.id,a.provider_account_id,a.professional_profile_id,
      pp.display_name as professional_name,pp.headline as professional_headline,
      a.independent_service_id,a.service_name_snapshot,a.starts_at,a.ends_at,
      a.status,a.price_minor,a.currency_code,a.delivery_mode,
      a.location_label_snapshot,a.travel_fee_minor_snapshot,
      a.cancellation_reason,a.service_started_at,a.service_ended_at,
      a.created_at,a.updated_at
    from public.independent_appointments a
    join public.professional_profiles pp
      on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
    where a.customer_id=v_actor
      and (p_status is null or a.status=p_status)
      and (p_from is null or a.starts_at>=p_from)
      and (p_to is null or a.starts_at<p_to)
    order by a.starts_at desc,a.id
    limit least(greatest(coalesce(p_limit,50),1),100)
    offset greatest(coalesce(p_offset,0),0)
  ) x;
  return v_result;
end;
$$;

create or replace function public.get_my_independent_bookings(
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.get_my_independent_bookings(
    p_status,p_from,p_to,p_limit,p_offset
  );
$$;

revoke all on function private.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) from public, anon, authenticated;
revoke all on function private.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) from public, anon, authenticated;
grant execute on function private.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) to authenticated;
grant execute on function private.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) to authenticated;
revoke all on function public.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) from public, anon;
revoke all on function public.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) from public, anon;
grant execute on function public.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) to authenticated;
grant execute on function public.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) to authenticated;

create index if not exists independent_appointments_provider_status_start_idx
  on public.independent_appointments(provider_account_id,status,starts_at);
create index if not exists independent_appointments_customer_start_idx
  on public.independent_appointments(customer_id,starts_at desc);
create index if not exists independent_appointments_professional_start_idx
  on public.independent_appointments(professional_profile_id,starts_at);
