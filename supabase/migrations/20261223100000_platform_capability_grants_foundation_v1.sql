-- Lilland platform capability grants.
-- This migration creates the private grant ledger only. It does not assign any
-- capabilities, alter existing authorization paths, or change live databases.
-- Grant/revoke RPCs are introduced in a dependent migration.

create table private.platform_capability_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  capability text not null
    check (capability in ('marketplace_moderator', 'catalogue_editor')),
  granted_by uuid not null,
  granted_at timestamptz not null default now(),
  grant_reason text not null
    check (char_length(btrim(grant_reason)) between 12 and 1000),
  revoked_by uuid,
  revoked_at timestamptz,
  revocation_reason text,
  constraint platform_capability_grant_revocation_pair
    check (
      (revoked_at is null and revoked_by is null and revocation_reason is null)
      or
      (revoked_at is not null
        and revoked_by is not null
        and revocation_reason is not null
        and char_length(btrim(revocation_reason)) between 12 and 1000
        and revoked_at >= granted_at)
    )
);

create unique index platform_capability_grants_one_active_per_user_capability
  on private.platform_capability_grants (user_id, capability)
  where revoked_at is null;

create index platform_capability_grants_user_history_idx
  on private.platform_capability_grants (user_id, granted_at desc);

create index platform_capability_grants_active_capability_idx
  on private.platform_capability_grants (capability, user_id)
  where revoked_at is null;

alter table private.platform_capability_grants enable row level security;

revoke all on table private.platform_capability_grants
  from public, anon, authenticated, service_role;

create or replace function private.guard_platform_capability_grant_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception using
      errcode = '55000',
      message = 'platform_capability_grant_history_is_immutable';
  end if;

  if tg_op <> 'UPDATE' then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.capability is distinct from old.capability
     or new.granted_by is distinct from old.granted_by
     or new.granted_at is distinct from old.granted_at
     or new.grant_reason is distinct from old.grant_reason then
    raise exception using
      errcode = '55000',
      message = 'platform_capability_grant_original_fields_are_immutable';
  end if;

  if old.revoked_at is not null then
    raise exception using
      errcode = '55000',
      message = 'platform_capability_grant_already_revoked';
  end if;

  if new.revoked_at is null
     or new.revoked_by is null
     or new.revocation_reason is null
     or char_length(btrim(new.revocation_reason)) not between 12 and 1000
     or new.revoked_at < old.granted_at then
    raise exception using
      errcode = '23514',
      message = 'platform_capability_grant_revocation_metadata_required';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_platform_capability_grant_history()
  from public, anon, authenticated, service_role;

create trigger platform_capability_grant_history_guard
  before update or delete on private.platform_capability_grants
  for each row
  execute function private.guard_platform_capability_grant_history();

comment on table private.platform_capability_grants is
  'Private append-preserving history of platform capabilities. No client or service-role table access; mutations occur only through owner-authorized database functions.';

comment on function private.guard_platform_capability_grant_history() is
  'Prevents deletion or rewriting of original grant facts. Permits only one complete active-to-revoked transition.';
