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
