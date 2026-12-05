-- 0007: photos (gallery, service images, stylist photos) and a public "opening hours" line.
-- The browser never writes: uploads go through our API (service key). Visitors only READ public image URLs.

-- 1) Storage bucket for images (public read, 5 MB, images only). Guarded so this file also runs on plain Postgres.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('salon-media', 'salon-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = true, file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg','image/png','image/webp'];
  end if;
end $$;

-- 2) Where each image lives (a path inside the bucket, never a full URL)
alter table public.salon_services add column if not exists image_path text;
alter table public.staff_profiles add column if not exists photo_path text;

create table if not exists public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  path text not null unique,
  alt text not null default '' check (length(alt) <= 160),
  caption text check (caption is null or length(caption) <= 160),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists gallery_images_order on public.gallery_images (sort_order, created_at desc);
alter table public.gallery_images enable row level security;   -- no policies: only the server key reads/writes
revoke all on public.gallery_images from anon, authenticated;
grant all on public.gallery_images to service_role;

-- 3) Allow the new "opening hours" setting (shown on the public site)
create or replace function public.save_settings(p_actor uuid, p_values jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare actor_role text; k text; v text;
begin
  select role into actor_role from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if actor_role is distinct from 'admin' then raise exception 'forbidden'; end if;
  for k, v in select key, value from jsonb_each_text(p_values) loop
    if k not in ('salon_name','salon_phone','salon_address','opening_hours','lead_minutes','cancel_hours') then raise exception 'invalid_setting'; end if;
    if k = 'lead_minutes' and not (v ~ '^\d+$' and v::int between 0 and 1440) then raise exception 'invalid_setting'; end if;
    if k = 'cancel_hours' and not (v ~ '^\d+$' and v::int between 0 and 72) then raise exception 'invalid_setting'; end if;
    if k in ('salon_name','salon_phone','salon_address') and length(v) > 120 then raise exception 'invalid_setting'; end if;
    if k = 'opening_hours' and length(v) > 200 then raise exception 'invalid_setting'; end if;
    insert into salon_settings (key, value, updated_by) values (k, v, p_actor)
      on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = p_actor;
  end loop;
  insert into audit_logs (actor_id, action, entity, meta) values (p_actor, 'settings.update', 'settings', p_values);
end $$;
revoke all on function public.save_settings(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_settings(uuid, jsonb) to service_role;
