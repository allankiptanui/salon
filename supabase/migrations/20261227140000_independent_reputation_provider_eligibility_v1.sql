-- Keep public reputation eligibility aligned with public profile eligibility.
-- A provider must be an active independent account with at least one active,
-- published service before any review aggregate is returned.
-- This migration changes no existing rows.

create or replace function private.get_independent_professional_reputation(
  p_professional_profile_id uuid
)
returns table (
  average_rating numeric,
  review_count bigint,
  rating_distribution jsonb,
  reviews jsonb
)
language sql
stable
security definer
set search_path = ''
as $function$
  with eligible as (
    select
      r.*,
      a.service_name_snapshot,
      row_number() over (
        partition by r.customer_id, r.professional_profile_id
        order by r.created_at desc, r.id desc
      ) as customer_provider_rank
    from public.independent_appointment_reviews r
    join public.independent_appointments a
      on a.id = r.appointment_id
    join public.professional_profiles pp
      on pp.id = r.professional_profile_id
    join public.profiles owner_profile
      on owner_profile.id = pp.user_id
     and owner_profile.suspended_at is null
     and owner_profile.deleted_at is null
    join public.provider_accounts pa
      on pa.id = pp.provider_account_id
     and pa.provider_type = 'independent'
     and pa.status = 'active'
    where r.professional_profile_id = p_professional_profile_id
      and r.status = 'published'
      and a.status = 'completed'
      and pp.publication_status = 'published'
      and pp.discoverable
      and exists (
        select 1
        from public.independent_services s
        where s.professional_profile_id = pp.id
          and s.provider_account_id = pp.provider_account_id
          and s.active = true
          and s.publication_status = 'published'
      )
  ),
  counted as (
    select *
    from eligible
    where customer_provider_rank = 1
  )
  select
    round(avg(rating)::numeric, 2),
    count(*)::bigint,
    coalesce((
      select jsonb_object_agg(stars::text, n)
      from (
        select rating as stars, count(*)::int as n
        from counted
        group by rating
      ) distribution
    ), '{}'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'rating', x.rating,
        'comment', x.comment,
        'service_name', x.service_name_snapshot,
        'created_at', x.created_at,
        'verified', true
      ) order by x.created_at desc)
      from (
        select *
        from counted
        order by created_at desc
        limit 20
      ) x
    ), '[]'::jsonb)
  from counted;
$function$;

revoke all on function private.get_independent_professional_reputation(uuid)
  from public, anon, authenticated;
grant execute on function private.get_independent_professional_reputation(uuid)
  to anon, authenticated;

comment on function private.get_independent_professional_reputation(uuid) is
  'Returns public reputation only for published reviews on completed appointments where the profile is published/discoverable, its owner is active, its provider account is active and independent, and it has an active published service.';
