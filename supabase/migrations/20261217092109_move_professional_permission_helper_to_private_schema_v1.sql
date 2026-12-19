
create schema if not exists private authorization postgres;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.provider_account_can_manage_professionals(uuid) set schema private;
revoke all on function private.provider_account_can_manage_professionals(uuid) from public, anon;
grant execute on function private.provider_account_can_manage_professionals(uuid) to authenticated;
