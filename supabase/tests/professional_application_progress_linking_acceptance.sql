-- Acceptance checks for professional application/provider/profile linking.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='professional_applications'
      and column_name='professional_profile_id'
  ) then raise exception 'missing_professional_application_profile_link'; end if;

  if not exists (
    select 1 from pg_trigger
    where tgname='professional_application_profile_link_guard'
      and not tgisinternal
  ) then raise exception 'missing_professional_application_profile_guard'; end if;

  if has_function_privilege('anon',
       'public.create_independent_provider_account(text)', 'EXECUTE') then
    raise exception 'anon_must_not_create_independent_provider_accounts';
  end if;
  if not has_function_privilege('authenticated',
       'public.create_independent_provider_account(text)', 'EXECUTE') then
    raise exception 'authenticated_account_creation_grant_missing';
  end if;

  if has_table_privilege('authenticated',
       'public.professional_applications', 'UPDATE') then
    raise exception 'authenticated_must_not_update_professional_applications_directly';
  end if;
end;
$$;
