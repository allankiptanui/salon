create or replace function public.provider_account_is_salon_member(p_salon_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1 from public.salon_memberships sm
    join public.profiles p on p.id = sm.user_id
    where sm.salon_id = p_salon_id
      and sm.user_id = (select auth.uid())
      and sm.active and p.suspended_at is null and p.deleted_at is null
  );
$$;
drop policy provider_accounts_read_member on public.provider_accounts;
create policy provider_accounts_read_member on public.provider_accounts
for select to authenticated using (
  (provider_type = 'salon' and public.provider_account_is_salon_member(salon_id))
  or (provider_type = 'independent' and public.provider_account_is_member(id))
);
drop policy provider_account_events_read_account_members on public.provider_account_events;
create policy provider_account_events_read_account_members on public.provider_account_events
for select to authenticated using (
  exists (
    select 1 from public.provider_accounts pa
    where pa.id = provider_account_events.provider_account_id
    and (
      (pa.provider_type = 'salon' and public.provider_account_is_salon_member(pa.salon_id))
      or (pa.provider_type = 'independent' and public.provider_account_is_member(pa.id))
    )
  )
);
revoke all on function public.provider_account_is_salon_member(uuid) from public, anon;
grant execute on function public.provider_account_is_salon_member(uuid) to authenticated, service_role;