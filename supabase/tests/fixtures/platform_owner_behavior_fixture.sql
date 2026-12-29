-- Disposable PostgreSQL fixture for platform-owner suspension behavior.
-- Reuses the production capability/audit/moderation fixture, then applies the
-- production global-suspension migration unchanged.
\ir marketplace_capability_behavior_fixture.sql

alter table public.profiles
  add column global_suspension_reason text,
  add column global_suspended_by uuid;

create table private.platform_owner_principal (
  user_id uuid primary key references public.profiles(id),
  singleton boolean not null default true check (singleton)
);
insert into private.platform_owner_principal(user_id, singleton)
values ('00000000-0000-0000-0000-000000000003', true);

update public.profiles
set deleted_at = now()
where id = '00000000-0000-0000-0000-000000000006';

\ir ../../migrations/20261223106000_platform_global_suspension_v1.sql

-- Read-only SECURITY DEFINER probes let the authenticated test actor verify
-- persisted state without granting that actor direct profile/audit table access.
create or replace function public.fixture_platform_profile_snapshot(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'suspended_at', profile_record.suspended_at,
    'global_suspension_reason', profile_record.global_suspension_reason,
    'global_suspended_by', profile_record.global_suspended_by
  )
  from public.profiles profile_record
  where profile_record.id = p_user_id
$function$;

create or replace function public.fixture_platform_suspension_audit_count(
  p_actor_user_id uuid,
  p_target_user_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = ''
as $function$
  select count(*)
  from private.platform_security_audit_events audit_record
  where audit_record.actor_user_id = p_actor_user_id
    and audit_record.target_user_id = p_target_user_id
    and audit_record.event_type in (
      'account.globally_suspended',
      'account.globally_restored'
    )
$function$;

revoke all on function public.fixture_platform_profile_snapshot(uuid) from public, anon, service_role;
revoke all on function public.fixture_platform_suspension_audit_count(uuid, uuid) from public, anon, service_role;
grant execute on function public.fixture_platform_profile_snapshot(uuid) to authenticated;
grant execute on function public.fixture_platform_suspension_audit_count(uuid, uuid) to authenticated;
