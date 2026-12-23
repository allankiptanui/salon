-- Platform capability authorization and owner-managed grant lifecycle.
-- Requires the capability ledger and platform audit foundation migrations.
-- No capabilities are assigned by this migration.

create or replace function private.has_platform_capability(p_capability text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
begin
  v_user_id := (select auth.uid());

  if v_user_id is null
     or p_capability is null
     or p_capability not in ('marketplace_moderator', 'catalogue_editor') then
    return false;
  end if;

  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    return false;
  end if;

  if not exists (
    select 1
    from public.profiles profile_record
    where profile_record.id = v_user_id
      and profile_record.suspended_at is null
      and profile_record.deleted_at is null
  ) then
    return false;
  end if;

  if public.is_platform_owner(v_user_id) then
    return true;
  end if;

  return exists (
    select 1
    from private.platform_capability_grants capability_grant
    where capability_grant.user_id = v_user_id
      and capability_grant.capability = p_capability
      and capability_grant.revoked_at is null
  );
end;
$function$;

revoke all on function private.has_platform_capability(text)
  from public, anon, authenticated, service_role;
grant execute on function private.has_platform_capability(text)
  to authenticated;

create or replace function private.platform_owner_grant_capability(
  p_user_id uuid,
  p_capability text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_target uuid;
  v_grant_id uuid;
begin
  v_actor := (select auth.uid());

  if v_actor is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception using errcode = '42501', message = 'multi_factor_authentication_required';
  end if;

  if not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_required';
  end if;

  if p_user_id is null or p_user_id = v_actor then
    raise exception using errcode = '22023', message = 'capability_recipient_invalid';
  end if;

  if p_capability is null
     or p_capability not in ('marketplace_moderator', 'catalogue_editor') then
    raise exception using errcode = '22023', message = 'platform_capability_invalid';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'platform_capability_grant_reason_invalid';
  end if;

  select profile_record.id
    into v_target
  from auth.users auth_user
  join public.profiles profile_record
    on profile_record.id = auth_user.id
  where auth_user.id = p_user_id
    and profile_record.suspended_at is null
    and profile_record.deleted_at is null
  for update of profile_record;

  if v_target is null then
    raise exception using errcode = 'P0002', message = 'active_capability_recipient_not_found';
  end if;

  insert into private.platform_capability_grants (
    user_id,
    capability,
    granted_by,
    grant_reason
  )
  values (
    p_user_id,
    p_capability,
    v_actor,
    btrim(p_reason)
  )
  returning id into v_grant_id;

  perform private.append_platform_security_audit_event(
    'capability.granted',
    p_user_id,
    btrim(p_reason),
    jsonb_build_object(
      'capability', p_capability,
      'grant_id', v_grant_id
    )
  );

  return v_grant_id;
end;
$function$;

revoke all on function private.platform_owner_grant_capability(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.platform_owner_grant_capability(uuid, text, text)
  to authenticated;

create or replace function private.platform_owner_revoke_capability(
  p_user_id uuid,
  p_capability text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_grant_id uuid;
begin
  v_actor := (select auth.uid());

  if v_actor is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception using errcode = '42501', message = 'multi_factor_authentication_required';
  end if;

  if not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_required';
  end if;

  if p_user_id is null or p_user_id = v_actor then
    raise exception using errcode = '22023', message = 'capability_recipient_invalid';
  end if;

  if p_capability is null
     or p_capability not in ('marketplace_moderator', 'catalogue_editor') then
    raise exception using errcode = '22023', message = 'platform_capability_invalid';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'platform_capability_revocation_reason_invalid';
  end if;

  select capability_grant.id
    into v_grant_id
  from private.platform_capability_grants capability_grant
  where capability_grant.user_id = p_user_id
    and capability_grant.capability = p_capability
    and capability_grant.revoked_at is null
  for update;

  if v_grant_id is null then
    raise exception using errcode = 'P0002', message = 'active_platform_capability_grant_not_found';
  end if;

  update private.platform_capability_grants
  set revoked_by = v_actor,
      revoked_at = now(),
      revocation_reason = btrim(p_reason)
  where id = v_grant_id
    and revoked_at is null;

  perform private.append_platform_security_audit_event(
    'capability.revoked',
    p_user_id,
    btrim(p_reason),
    jsonb_build_object(
      'capability', p_capability,
      'grant_id', v_grant_id
    )
  );

  return v_grant_id;
end;
$function$;

revoke all on function private.platform_owner_revoke_capability(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.platform_owner_revoke_capability(uuid, text, text)
  to authenticated;

comment on function private.has_platform_capability(text) is
  'Returns true only for the authenticated active platform owner or a user with the named active platform capability, and only with aal2. Unknown capabilities fail closed.';

comment on function private.platform_owner_grant_capability(uuid, text, text) is
  'Grants a supported platform capability to another active account. Requires the authenticated platform owner and aal2; grant and audit are atomic.';

comment on function private.platform_owner_revoke_capability(uuid, text, text) is
  'Revokes an active platform capability. Requires the authenticated platform owner and aal2; revocation and audit are atomic.';

 
-- Public, request-bound wrapper for server-rendered capability gates.
-- It reveals only the current caller's boolean capability result.
create or replace function public.has_platform_capability(p_capability text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.has_platform_capability(p_capability);
$function$;

revoke all on function public.has_platform_capability(text)
  from public, anon, service_role;
grant execute on function public.has_platform_capability(text)
  to authenticated;

comment on function public.has_platform_capability(text) is
  'Request-bound wrapper returning only the current authenticated caller capability result; authorization remains enforced by the private helper.';

 
-- Public request-bound wrappers for owner capability management.
-- The private SECURITY DEFINER functions retain the authorization boundary.

create or replace function public.platform_owner_grant_capability(
  p_user_id uuid,
  p_capability text,
  p_reason text
)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.platform_owner_grant_capability(p_user_id, p_capability, p_reason);
$function$;

revoke all on function public.platform_owner_grant_capability(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_grant_capability(uuid, text, text)
  to authenticated;

create or replace function public.platform_owner_revoke_capability(
  p_user_id uuid,
  p_capability text,
  p_reason text
)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.platform_owner_revoke_capability(p_user_id, p_capability, p_reason);
$function$;

revoke all on function public.platform_owner_revoke_capability(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_revoke_capability(uuid, text, text)
  to authenticated;

create or replace function public.platform_owner_list_capability_grants()
returns table (
  id uuid,
  user_id uuid,
  capability text,
  granted_by uuid,
  granted_at timestamptz,
  grant_reason text,
  revoked_by uuid,
  revoked_at timestamptz,
  revocation_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  return query
  select
    grant_record.id,
    grant_record.user_id,
    grant_record.capability,
    grant_record.granted_by,
    grant_record.granted_at,
    grant_record.grant_reason,
    grant_record.revoked_by,
    grant_record.revoked_at,
    grant_record.revocation_reason
  from private.platform_capability_grants grant_record
  order by grant_record.granted_at desc, grant_record.id;
end;
$function$;

revoke all on function public.platform_owner_list_capability_grants()
  from public, anon, service_role;
grant execute on function public.platform_owner_list_capability_grants()
  to authenticated;

comment on function public.platform_owner_grant_capability(uuid, text, text) is
  'Request-bound public wrapper for the private owner/MFA-authorized capability grant operation.';

comment on function public.platform_owner_revoke_capability(uuid, text, text) is
  'Request-bound public wrapper for the private owner/MFA-authorized capability revoke operation.';

comment on function public.platform_owner_list_capability_grants() is
  'Returns capability grant history only to the authenticated platform owner with aal2.';
