-- 0001: user profiles + roles. Run first (Supabase -> SQL Editor).
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  role text not null default 'customer' check (role in ('customer','staff','manager','admin')),
  suspended_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index profiles_role on public.profiles (role);
create index profiles_email on public.profiles (lower(email));

-- every new auth user automatically gets a CUSTOMER profile (roles can never be self-assigned)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select using (auth.uid() = id);
-- no update/insert policy: profile changes go through the API (server validates role fields)
