-- Platform-wide security audit ledger.
-- Kept separate from Salon audit_logs, whose salon_id is tenant-scoped.
-- This migration creates the owner-authorized writer but does not apply it
-- to the live database or change any existing application route.

create table private.platform_security_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null,
  target_user_id uuid,
  event_type text not null
    check (event_type in (
      'capability.granted',
      'capability.revoked',
      'account.globally_suspended',
      'account.globally_restored'
    )),
  reason text not null
    check (char_length(btrim(reason)) between 12 and 1000),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 16384),
  created_at timestamptz not null default now()
);

create index platform_security_audit_events_created_at_idx
  on private.platform_security_audit_events (created_at desc);

create index platform_security_audit_events_actor_idx
  on private.platform_security_audit_events (actor_user_id, created_at desc);

create index platform_security_audit_events_target_idx
  on private.platform_security_audit_events (target_user_id, created_at desc)
  where target_user_id is not null;

alter table private.platform_security_audit_events enable row level security;

revoke all on table private.platform_security_audit_events
  from public, anon, authenticated, service_role;

create or replace function private.guard_platform_security_audit_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  raise exception using
    errcode = '55000',
    message = 'platform_security_audit_events_are_append_only';
end;
$function$;

revoke all on function private.guard_platform_security_audit_append_only()
  from public, anon, authenticated, service_role;

create trigger platform_security_audit_append_only_guard
  before update or delete on private.platform_security_audit_events
  for each row
  execute function private.guard_platform_security_audit_append_only();

create or replace function private.append_platform_security_audit_event(
  p_event_type text,
  p_target_user_id uuid,
  p_reason text,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_event_id uuid;
  v_metadata jsonb;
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

  if p_event_type is null or p_event_type not in (
    'capability.granted',
    'capability.revoked',
    'account.globally_suspended',
    'account.globally_restored'
  ) then
    raise exception using errcode = '22023', message = 'unsupported_platform_security_event_type';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'platform_security_audit_reason_invalid';
  end if;

  v_metadata := coalesce(p_metadata, '{}'::jsonb);
  if jsonb_typeof(v_metadata) <> 'object' or pg_column_size(v_metadata) > 16384 then
    raise exception using errcode = '22023', message = 'platform_security_audit_metadata_invalid';
  end if;

  insert into private.platform_security_audit_events (
    actor_user_id,
    target_user_id,
    event_type,
    reason,
    metadata
  )
  values (
    v_actor,
    p_target_user_id,
    p_event_type,
    btrim(p_reason),
    v_metadata
  )
  returning id into v_event_id;

  return v_event_id;
end;
$function$;

revoke all on function private.append_platform_security_audit_event(text, uuid, text, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function private.append_platform_security_audit_event(text, uuid, text, jsonb)
  to authenticated;

comment on table private.platform_security_audit_events is
  'Append-only platform-wide security audit ledger. Separate from tenant-scoped Salon audit_logs.';

comment on function private.append_platform_security_audit_event(text, uuid, text, jsonb) is
  'Appends platform security events only for the authenticated platform owner with an aal2 JWT. Must be called in the same transaction as the protected operation.';

 
-- Owner-only read path for platform security audit history. The private table
-- remains inaccessible to browser and service-role table clients.
create or replace function public.platform_owner_list_security_audit_events(
  p_limit integer default 100
)
returns table (
  id uuid,
  actor_user_id uuid,
  target_user_id uuid,
  event_type text,
  reason text,
  metadata jsonb,
  created_at timestamptz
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
    audit_event.id,
    audit_event.actor_user_id,
    audit_event.target_user_id,
    audit_event.event_type,
    audit_event.reason,
    audit_event.metadata,
    audit_event.created_at
  from private.platform_security_audit_events audit_event
  order by audit_event.created_at desc, audit_event.id desc
  limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$function$;

revoke all on function public.platform_owner_list_security_audit_events(integer)
  from public, anon, service_role;
grant execute on function public.platform_owner_list_security_audit_events(integer)
  to authenticated;

comment on function public.platform_owner_list_security_audit_events(integer) is
  'Returns recent platform security audit events only to the authenticated platform owner with aal2.';
