create table if not exists public.user_workspace_preferences (
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (salon_id, user_id),
  constraint user_workspace_preferences_object check (jsonb_typeof(preferences) = 'object')
);
create index if not exists user_workspace_preferences_user_idx
  on public.user_workspace_preferences (user_id, salon_id);
alter table public.user_workspace_preferences enable row level security;
revoke all on public.user_workspace_preferences from anon, authenticated, public;
grant all on public.user_workspace_preferences to service_role;