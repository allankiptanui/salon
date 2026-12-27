-- Acceptance checks for the existing shared API rate limiter used by signup.
do $$
declare
  v_rls boolean;
begin
  select c.relrowsecurity into v_rls
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='api_rate_limits';

  if v_rls is distinct from true then
    raise exception 'api_rate_limits must have RLS enabled';
  end if;

  if has_table_privilege('anon','public.api_rate_limits','select')
     or has_table_privilege('anon','public.api_rate_limits','insert')
     or has_table_privilege('authenticated','public.api_rate_limits','select')
     or has_table_privilege('authenticated','public.api_rate_limits','insert') then
    raise exception 'client roles must not access api_rate_limits';
  end if;

  if has_function_privilege('anon','public.consume_rate_limit(text,integer,integer)','execute')
     or has_function_privilege('authenticated','public.consume_rate_limit(text,integer,integer)','execute') then
    raise exception 'client roles must not execute consume_rate_limit';
  end if;

  if not has_function_privilege('service_role','public.consume_rate_limit(text,integer,integer)','execute') then
    raise exception 'service_role must execute consume_rate_limit';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname='consume_rate_limit'
      and p.prosecdef
      and p.proconfig @> array['search_path=public']
  ) then
    raise exception 'consume_rate_limit must be SECURITY DEFINER with pinned search_path';
  end if;
end;
$$;
