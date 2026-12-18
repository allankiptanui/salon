-- Batch read of approved verified reputation for marketplace result cards.
create or replace function private.get_independent_professional_reputations(p_professional_profile_ids uuid[])
returns table(professional_profile_id uuid,average_rating numeric,review_count bigint)
language sql stable security definer set search_path=pg_catalog,public,auth,private as $$
 with requested as (
  select distinct x.id
  from unnest(coalesce(p_professional_profile_ids,'{}'::uuid[])) as x(id)
  where x.id is not null
  limit 100
 )
 select requested.id, reputation.average_rating, reputation.review_count
 from requested
 cross join lateral private.get_independent_professional_reputation(requested.id) reputation
 where reputation.review_count>0
$$;
create or replace function public.get_independent_professional_reputations(p_professional_profile_ids uuid[])
returns table(professional_profile_id uuid,average_rating numeric,review_count bigint)
language sql stable security invoker set search_path=pg_catalog,public,auth,private
as $$ select * from private.get_independent_professional_reputations(p_professional_profile_ids) $$;
revoke all on function private.get_independent_professional_reputations(uuid[]) from public;
grant execute on function private.get_independent_professional_reputations(uuid[]) to anon,authenticated;
revoke all on function public.get_independent_professional_reputations(uuid[]) from public;
grant execute on function public.get_independent_professional_reputations(uuid[]) to anon,authenticated;
