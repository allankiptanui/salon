-- Platform-wide suspension and restoration.
-- Deliberately separate from Salon membership suspension. This operation does
-- not deactivate staff records, cancel appointments, or rewrite tenant records.

create or replace function public.platform_owner_set_global_suspension(
  p_user_id uuid,
  p_suspended boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_target_suspended_at timestamptz;
  v_target_deleted_at timestamptz;
  v_event_type text;
  v_event_id uuid;
begin
  if v_actor is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_user_id is null or p_suspended is null then
    raise exception using errcode = '22023', message = 'global_suspension_target_and_state_required';
  end if;

  if p_user_id = v_actor then
    raise exception using errcode = '42501', message = 'platform_owner_cannot_suspend_self';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'global_suspension_reason_invalid';
  end if;

  if exists (
    select 1
    from private.platform_owner_principal owner_record
    where owner_record.singleton is true
      and owner_record.user_id = p_user_id
  ) then
    raise exception using errcode = '42501', message = 'platform_owner_principal_is_protected';
  end if;

  select profile_record.suspended_at, profile_record.deleted_at
    into v_target_suspended_at, v_target_deleted_at
  from public.profiles profile_record
  where profile_record.id = p_user_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'global_suspension_target_not_found';
  end if;

  if v_target_deleted_at is not null then
    raise exception using errcode = '22023', message = 'deleted_account_cannot_be_globally_suspended_or_restored';
  end if;

  if p_suspended then
    if v_target_suspended_at is not null then
      raise exception using errcode = '22023', message = 'account_already_globally_suspended';
    end if;

    update public.profiles
    set suspended_at = now(),
        global_suspension_reason = btrim(p_reason),
        global_suspended_by = v_actor
    where id = p_user_id;

    v_event_type := 'account.globally_suspended';
  else
    if v_target_suspended_at is null then
      raise exception using errcode = '22023', message = 'account_not_globally_suspended';
    end if;

    update public.profiles
    set suspended_at = null,
        global_suspension_reason = null,
        global_suspended_by = null
    where id = p_user_id;

    v_event_type := 'account.globally_restored';
  end if;

  v_event_id := private.append_platform_security_audit_event(
    v_event_type,
    p_user_id,
    btrim(p_reason),
    jsonb_build_object(
      'suspended', p_suspended,
      'operation', 'platform_global_account_control'
    )
  );

  return jsonb_build_object(
    'user_id', p_user_id,
    'suspended', p_suspended,
    'audit_event_id', v_event_id
  );
end;
$function$;

revoke all on function public.platform_owner_set_global_suspension(uuid, boolean, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_set_global_suspension(uuid, boolean, text)
  to authenticated;

comment on function public.platform_owner_set_global_suspension(uuid, boolean, text) is
  'Platform-owner/MFA-only global account suspension and restoration. Derives actor from auth.uid(), writes the profile change and platform audit atomically, and does not alter Salon membership or booking records.';
