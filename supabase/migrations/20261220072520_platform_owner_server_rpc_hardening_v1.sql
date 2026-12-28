-- Keep the owner predicate server-only: the caller must pass a user ID obtained
-- from verified request claims in a server-only module using the secret key.
drop function public.is_platform_owner();

create function public.is_platform_owner(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.platform_owner_principal owner_record
    join public.profiles profile_record
      on profile_record.id = owner_record.user_id
    where owner_record.singleton is true
      and owner_record.user_id = p_user_id
      and profile_record.suspended_at is null
      and profile_record.deleted_at is null
  );
$function$;

revoke all on function public.is_platform_owner(uuid) from public, anon, authenticated;
grant execute on function public.is_platform_owner(uuid) to service_role;

comment on function public.is_platform_owner(uuid) is
  'Server-only predicate. Accepts only a user ID derived from verified Supabase Auth claims by trusted server code; checks the exclusive principal and active profile.';
