create table public.provider_accounts (
  id uuid primary key default gen_random_uuid(),
  provider_type text not null check (provider_type in ('salon','independent')),
  salon_id uuid references public.salons(id) on delete restrict,
  account_name text,
  status text not null default 'active' check (status in ('active','pending','suspended','closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint provider_accounts_type_owner_check check (
    (provider_type = 'salon' and salon_id is not null) or
    (provider_type = 'independent' and salon_id is null)
  ),
  constraint provider_accounts_name_check check (
    account_name is null or length(btrim(account_name)) between 1 and 120
  )
);
create unique index provider_accounts_salon_id_key on public.provider_accounts(salon_id) where provider_type = 'salon';
create index provider_accounts_type_status_idx on public.provider_accounts(provider_type, status);

create table public.provider_account_memberships (
  id uuid primary key default gen_random_uuid(),
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  role text not null check (role in ('owner','admin','manager','assistant')),
  active boolean not null default true,
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider_account_id, user_id)
);
create unique index provider_account_one_active_owner_idx on public.provider_account_memberships(provider_account_id) where role = 'owner' and active;
create index provider_account_memberships_user_idx on public.provider_account_memberships(user_id, active);

create table public.provider_account_events (
  id bigint generated always as identity primary key,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete restrict,
  event_type text not null check (length(btrim(event_type)) between 3 and 80),
  event_data jsonb not null default '{}'::jsonb check (jsonb_typeof(event_data) = 'object'),
  created_at timestamptz not null default now()
);
create index provider_account_events_account_created_idx on public.provider_account_events(provider_account_id, created_at desc);

create or replace function public.provider_account_is_member(p_provider_account_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1 from public.provider_account_memberships pam
    join public.profiles p on p.id = pam.user_id
    where pam.provider_account_id = p_provider_account_id
      and pam.user_id = (select auth.uid())
      and pam.active and p.suspended_at is null and p.deleted_at is null
  );
$$;

create or replace function public.provider_account_membership_guard()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_provider_type text;
begin
  select provider_type into v_provider_type from public.provider_accounts
  where id = new.provider_account_id for key share;
  if not found or v_provider_type <> 'independent' then
    raise exception 'provider_membership_requires_independent_account';
  end if;
  return new;
end;
$$;
create trigger provider_account_membership_guard_trg
before insert or update of provider_account_id, role, active
on public.provider_account_memberships
for each row execute function public.provider_account_membership_guard();

create or replace function public.provider_account_events_immutable()
returns trigger language plpgsql set search_path = pg_catalog, public
as $$ begin raise exception 'provider_account_events_are_append_only'; end; $$;
create trigger provider_account_events_no_update_delete
before update or delete on public.provider_account_events
for each row execute function public.provider_account_events_immutable();

create or replace function public.ensure_salon_provider_account()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_provider_account_id uuid;
begin
  insert into public.provider_accounts(provider_type, salon_id, status)
  values ('salon', new.id, 'active')
  on conflict do nothing returning id into v_provider_account_id;
  if v_provider_account_id is not null then
    insert into public.provider_account_events(provider_account_id, event_type, event_data)
    values (v_provider_account_id, 'salon_provider_account_created',
      jsonb_build_object('salon_id', new.id, 'source', 'salon_insert_trigger'));
  end if;
  return new;
end;
$$;
create trigger salons_create_provider_account_trg
after insert on public.salons
for each row execute function public.ensure_salon_provider_account();

insert into public.provider_accounts(provider_type, salon_id, status)
select 'salon', s.id, 'active' from public.salons s on conflict do nothing;

insert into public.provider_account_events(provider_account_id, event_type, event_data)
select pa.id, 'salon_provider_account_backfilled',
  jsonb_build_object('salon_id', pa.salon_id, 'source', 'phase_2_migration')
from public.provider_accounts pa
where pa.provider_type = 'salon'
and not exists (
  select 1 from public.provider_account_events e
  where e.provider_account_id = pa.id
  and e.event_type = 'salon_provider_account_backfilled'
);

create or replace function public.create_independent_provider_account(p_account_name text default null)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_profile_active boolean;
  v_provider_account_id uuid;
  v_account_name text := nullif(btrim(p_account_name), '');
begin
  if v_actor_id is null then raise exception 'authentication_required'; end if;
  if p_account_name is not null and length(btrim(p_account_name)) not between 1 and 120 then
    raise exception 'provider_account_name_invalid';
  end if;
  select (suspended_at is null and deleted_at is null) into v_profile_active
  from public.profiles where id = v_actor_id;
  if not found or not v_profile_active then raise exception 'active_profile_required'; end if;

  insert into public.provider_accounts(provider_type, account_name, status, created_by)
  values ('independent', v_account_name, 'active', v_actor_id)
  returning id into v_provider_account_id;

  insert into public.provider_account_memberships(provider_account_id, user_id, role, active, invited_by)
  values (v_provider_account_id, v_actor_id, 'owner', true, v_actor_id);

  insert into public.provider_account_events(provider_account_id, actor_user_id, event_type, event_data)
  values (v_provider_account_id, v_actor_id, 'independent_provider_account_created',
    jsonb_build_object('provider_type','independent'));
  return v_provider_account_id;
end;
$$;

alter table public.provider_accounts enable row level security;
alter table public.provider_account_memberships enable row level security;
alter table public.provider_account_events enable row level security;

revoke all on public.provider_accounts from anon, authenticated;
revoke all on public.provider_account_memberships from anon, authenticated;
revoke all on public.provider_account_events from anon, authenticated;
grant select on public.provider_accounts to authenticated;
grant select on public.provider_account_memberships to authenticated;
grant select on public.provider_account_events to authenticated;
grant all on public.provider_accounts to service_role;
grant all on public.provider_account_memberships to service_role;
grant all on public.provider_account_events to service_role;

create policy provider_accounts_read_member on public.provider_accounts
for select to authenticated using (
  (provider_type = 'salon' and exists (
    select 1 from public.salon_memberships sm
    join public.profiles p on p.id = sm.user_id
    where sm.salon_id = provider_accounts.salon_id
      and sm.user_id = (select auth.uid()) and sm.active
      and p.suspended_at is null and p.deleted_at is null
  ))
  or (provider_type = 'independent' and public.provider_account_is_member(id))
);

create policy provider_account_memberships_read_account_members on public.provider_account_memberships
for select to authenticated using (
  user_id = (select auth.uid()) or public.provider_account_is_member(provider_account_id)
);

create policy provider_account_events_read_account_members on public.provider_account_events
for select to authenticated using (
  exists (
    select 1 from public.provider_accounts pa
    where pa.id = provider_account_events.provider_account_id
    and (
      (pa.provider_type = 'salon' and exists (
        select 1 from public.salon_memberships sm
        join public.profiles p on p.id = sm.user_id
        where sm.salon_id = pa.salon_id
          and sm.user_id = (select auth.uid()) and sm.active
          and p.suspended_at is null and p.deleted_at is null
      ))
      or (pa.provider_type = 'independent' and public.provider_account_is_member(pa.id))
    )
  )
);

revoke all on function public.provider_account_is_member(uuid) from public, anon;
grant execute on function public.provider_account_is_member(uuid) to authenticated, service_role;
revoke all on function public.create_independent_provider_account(text) from public, anon;
grant execute on function public.create_independent_provider_account(text) to authenticated, service_role;
