-- Phase 2B sequence 3: bounded public preview of real bookable times.
-- The same private slot engine remains authoritative; this RPC returns only
-- service IDs and up to three slot start instants per requested service.
create or replace function public.preview_independent_marketplace_service_slots(
  p_date date,
  p_service_ids uuid[]
)
returns table(service_id uuid, slots timestamptz[])
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_date is null then raise exception 'availability_date_required'; end if;
  if p_service_ids is null or cardinality(p_service_ids)>30 then
    raise exception 'invalid_service_id_list';
  end if;
  if p_date > current_date + 366 then
    raise exception 'availability_date_too_far';
  end if;

  return query
  select s.id,
         array(
           select candidate.slot
           from private.compute_independent_booking_slots_core(p.id,s.id,p_date,true) candidate
           order by candidate.slot
           limit 3
         ) as slots
  from (
    select distinct requested.service_id
    from unnest(p_service_ids) requested(service_id)
  ) requested
  join public.independent_services s on s.id=requested.service_id
  join public.professional_profiles p
    on p.id=s.professional_profile_id
   and p.provider_account_id=s.provider_account_id
   and p.publication_status='published'
   and p.discoverable=true
  join public.provider_accounts a
    on a.id=s.provider_account_id
   and a.provider_type='independent'
   and a.status='active'
  where s.active and s.publication_status='published'
    and exists (
      select 1
      from private.compute_independent_booking_slots_core(p.id,s.id,p_date,true) available
    )
  order by s.id;
end;
$function$;

revoke all on function public.preview_independent_marketplace_service_slots(date,uuid[]) from public;
revoke all on function public.preview_independent_marketplace_service_slots(date,uuid[]) from anon, authenticated;
grant execute on function public.preview_independent_marketplace_service_slots(date,uuid[]) to anon, authenticated;
