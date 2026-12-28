-- Server-only boundary for anonymous Marketplace reads.
-- Browser callers must use the rate-limited Next.js read service.
-- Preserve service_role access for the discovery/profile SECURITY INVOKER call chains.

grant usage on schema private to service_role;

-- Public PostgREST entry points: service_role only.
revoke all on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) from public, anon, authenticated;
grant execute on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) to service_role;

revoke all on function public.search_independent_marketplace_nearby(
  text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer
) from public, anon, authenticated;
grant execute on function public.search_independent_marketplace_nearby(
  text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer
) to service_role;

revoke all on function public.search_independent_marketplace(
  text,text,uuid,bigint,bigint,integer,integer
) from public, anon, authenticated;
grant execute on function public.search_independent_marketplace(
  text,text,uuid,bigint,bigint,integer,integer
) to service_role;

revoke all on function public.filter_independent_marketplace_available_services(date,uuid[])
  from public, anon, authenticated;
grant execute on function public.filter_independent_marketplace_available_services(date,uuid[])
  to service_role;

revoke all on function public.preview_independent_marketplace_service_slots(date,uuid[])
  from public, anon, authenticated;
grant execute on function public.preview_independent_marketplace_service_slots(date,uuid[])
  to service_role;

revoke all on function public.get_independent_professional_public_profile(uuid)
  from public, anon, authenticated;
grant execute on function public.get_independent_professional_public_profile(uuid)
  to service_role;

revoke all on function public.get_independent_professional_booking_options(uuid)
  from public, anon, authenticated;
grant execute on function public.get_independent_professional_booking_options(uuid)
  to service_role;

revoke all on function public.get_independent_professional_reputation(uuid)
  from public, anon, authenticated;
grant execute on function public.get_independent_professional_reputation(uuid)
  to service_role;

revoke all on function public.get_independent_professional_reputations(uuid[])
  from public, anon, authenticated;
grant execute on function public.get_independent_professional_reputations(uuid[])
  to service_role;

-- SECURITY INVOKER wrappers above must retain permission to call their
-- SECURITY DEFINER implementations as service_role. These helpers are in
-- the non-exposed private schema and are no longer directly executable by
-- anon/authenticated roles.
revoke all on function private.search_independent_marketplace(
  text,text,uuid,bigint,bigint,integer,integer
) from public, anon, authenticated;
grant execute on function private.search_independent_marketplace(
  text,text,uuid,bigint,bigint,integer,integer
) to service_role;

revoke all on function private.search_independent_marketplace_nearby(
  text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer
) from public, anon, authenticated;
grant execute on function private.search_independent_marketplace_nearby(
  text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer
) to service_role;

revoke all on function private.get_independent_professional_public_profile(uuid)
  from public, anon, authenticated;
grant execute on function private.get_independent_professional_public_profile(uuid)
  to service_role;

revoke all on function private.get_independent_professional_booking_options(uuid)
  from public, anon, authenticated;
grant execute on function private.get_independent_professional_booking_options(uuid)
  to service_role;

revoke all on function private.get_independent_professional_reputation(uuid)
  from public, anon, authenticated;
grant execute on function private.get_independent_professional_reputation(uuid)
  to service_role;

revoke all on function private.get_independent_professional_reputations(uuid[])
  from public, anon, authenticated;
grant execute on function private.get_independent_professional_reputations(uuid[])
  to service_role;

comment on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) is 'Server-only Marketplace discovery entry point; browser reads use the rate-limited application service.';
