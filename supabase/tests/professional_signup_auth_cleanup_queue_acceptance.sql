-- Structural acceptance checks for the professional signup Auth cleanup queue.
do $$
declare
  v_rls boolean;
begin
  select c.relrowsecurity into v_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'professional_signup_auth_cleanup_queue';

  if v_rls is distinct from true then
    raise exception 'cleanup queue must have RLS enabled';
  end if;

  if has_table_privilege('anon', 'public.professional_signup_auth_cleanup_queue', 'select')
     or has_table_privilege('anon', 'public.professional_signup_auth_cleanup_queue', 'insert')
     or has_table_privilege('authenticated', 'public.professional_signup_auth_cleanup_queue', 'select')
     or has_table_privilege('authenticated', 'public.professional_signup_auth_cleanup_queue', 'insert') then
    raise exception 'client roles must not access cleanup queue';
  end if;

  if not has_table_privilege('service_role', 'public.professional_signup_auth_cleanup_queue', 'insert')
     or not has_table_privilege('service_role', 'public.professional_signup_auth_cleanup_queue', 'update') then
    raise exception 'service_role must be able to enqueue and refresh cleanup records';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'professional_signup_auth_cleanup_queue'
  ) then
    raise exception 'cleanup queue must not expose client policies';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'professional_signup_auth_cleanup_queue'
      and column_name in ('email', 'phone', 'password', 'access_token', 'request_body')
  ) then
    raise exception 'cleanup queue must not store credentials or contact details';
  end if;
end;
$$;
