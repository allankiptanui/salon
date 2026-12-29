-- Server-only boundary for anonymous Marketplace reads.
-- Browser requests use the rate-limited Next.js read service.
-- Preserve service_role access for active SECURITY INVOKER call chains.
-- Two legacy public RPCs have no active application callsites and are fully retired.

revoke usage on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

-- Active public PostgREST entry points: service_role only.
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

-- These two legacy RPCs have no active application callsite. Retire them
-- completely rather than granting the privileged server role unnecessary access.
revoke all on function public.search_independent_marketplace(
  text,text,uuid,bigint,bigint,integer,integer
) from public, anon, authenticated, service_role;

revoke all on function public.filter_independent_marketplace_available_services(date,uuid[])
  from public, anon, authenticated, service_role;

-- SECURITY INVOKER wrappers above must retain permission to call their
-- SECURITY DEFINER implementations as service_role. These five private
-- implementations are not exposed in the Data API.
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

-- The private legacy search implementation is also retired completely.
revoke all on function private.search_independent_marketplace(
  text,text,uuid,bigint,bigint,integer,integer
) from public, anon, authenticated, service_role;

comment on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) is 'Server-only Marketplace discovery entry point; browser reads use the rate-limited application service.';
