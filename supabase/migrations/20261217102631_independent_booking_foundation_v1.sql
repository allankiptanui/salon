
create table public.independent_appointments (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 independent_service_id uuid not null,
 customer_id uuid not null references public.profiles(id) on delete restrict,
 provider_location_id uuid,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 busy_starts_at timestamptz not null,
 busy_ends_at timestamptz not null,
 buffer_before_snapshot smallint not null default 0 check (buffer_before_snapshot between 0 and 180),
 buffer_after_snapshot smallint not null default 0 check (buffer_after_snapshot between 0 and 180),
 duration_minutes_snapshot smallint not null check (duration_minutes_snapshot between 5 and 720),
 service_name_snapshot text not null,
 price_minor bigint not null check (price_minor>=0),
 currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
 status text not null default 'pending'
   check (status in ('pending','confirmed','in_service','completed','cancelled','no_show')),
 idempotency_key text not null check (length(btrim(idempotency_key)) between 16 and 128),
 notes text check (notes is null or length(notes)<=1000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint independent_appointments_time_check check (ends_at>starts_at),
 constraint independent_appointments_busy_time_check check (busy_ends_at>busy_starts_at),
 constraint independent_appointments_duration_check check (extract(epoch from (ends_at-starts_at))/60=duration_minutes_snapshot),
 constraint independent_appointments_profile_provider_fk
   foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete restrict,
 constraint independent_appointments_service_provider_fk
   foreign key (independent_service_id,provider_account_id)
   references public.independent_services(id,provider_account_id) on delete restrict,
 constraint independent_appointments_location_provider_fk
   foreign key (provider_account_id,provider_location_id)
   references public.provider_locations(provider_account_id,id) on delete restrict,
 constraint independent_appointments_customer_idempotency_uq unique(customer_id,idempotency_key),
 constraint independent_appointments_no_overlap
   exclude using gist (
     professional_profile_id with =,
     tstzrange(busy_starts_at,busy_ends_at,'[)') with &&
   ) where (status in ('pending','confirmed','in_service'))
);

create table public.independent_appointment_slot_holds (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 independent_service_id uuid not null,
 customer_id uuid not null references public.profiles(id) on delete restrict,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 busy_starts_at timestamptz not null,
 busy_ends_at timestamptz not null,
 buffer_before_snapshot smallint not null default 0 check (buffer_before_snapshot between 0 and 180),
 buffer_after_snapshot smallint not null default 0 check (buffer_after_snapshot between 0 and 180),
 duration_minutes_snapshot smallint not null check (duration_minutes_snapshot between 5 and 720),
 status text not null default 'held' check (status in ('held','claimed','expired','cancelled')),
 expires_at timestamptz not null,
 idempotency_key text not null check (length(btrim(idempotency_key)) between 16 and 128),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint independent_slot_holds_time_check check (ends_at>starts_at),
 constraint independent_slot_holds_busy_time_check check (busy_ends_at>busy_starts_at),
 constraint independent_slot_holds_duration_check check (extract(epoch from (ends_at-starts_at))/60=duration_minutes_snapshot),
 constraint independent_slot_holds_profile_provider_fk
   foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete restrict,
 constraint independent_slot_holds_service_provider_fk
   foreign key (independent_service_id,provider_account_id)
   references public.independent_services(id,provider_account_id) on delete restrict,
 constraint independent_slot_holds_customer_idempotency_uq unique(customer_id,idempotency_key),
 constraint independent_slot_holds_no_overlap
   exclude using gist (
     professional_profile_id with =,
     tstzrange(busy_starts_at,busy_ends_at,'[)') with &&
   ) where (status='held')
);

create table public.independent_appointment_events (
 id bigint generated always as identity primary key,
 independent_appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null references public.professional_profiles(id) on delete restrict,
 actor_id uuid references public.profiles(id) on delete set null,
 event_type text not null,
 from_status text,
 to_status text,
 reason text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);

create index independent_appointments_customer_idx on public.independent_appointments(customer_id,starts_at desc);
create index independent_appointments_provider_idx on public.independent_appointments(provider_account_id,starts_at desc);
create index independent_appointments_profile_status_idx on public.independent_appointments(professional_profile_id,status,starts_at);
create index independent_slot_holds_customer_idx on public.independent_appointment_slot_holds(customer_id,status,expires_at);
create index independent_slot_holds_profile_idx on public.independent_appointment_slot_holds(professional_profile_id,status,expires_at);
create index independent_appointment_events_provider_idx on public.independent_appointment_events(provider_account_id,created_at desc);
create index independent_appointment_events_profile_idx on public.independent_appointment_events(professional_profile_id,created_at desc);

create or replace function private.set_independent_booking_busy_window()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin
 new.busy_starts_at:=new.starts_at-(new.buffer_before_snapshot::double precision*interval '1 minute');
 new.busy_ends_at:=new.ends_at+(new.buffer_after_snapshot::double precision*interval '1 minute');
 return new;
end;
$$;
revoke all on function private.set_independent_booking_busy_window() from public, anon, authenticated;

create trigger independent_appointments_busy_window
 before insert or update of starts_at,ends_at,buffer_before_snapshot,buffer_after_snapshot
 on public.independent_appointments
 for each row execute function private.set_independent_booking_busy_window();

create trigger independent_slot_holds_busy_window
 before insert or update of starts_at,ends_at,buffer_before_snapshot,buffer_after_snapshot
 on public.independent_appointment_slot_holds
 for each row execute function private.set_independent_booking_busy_window();

alter table public.independent_appointments enable row level security;
alter table public.independent_appointment_slot_holds enable row level security;
alter table public.independent_appointment_events enable row level security;

grant select on public.independent_appointments to authenticated;
grant select on public.independent_appointment_slot_holds to authenticated;
grant select on public.independent_appointment_events to authenticated;

create policy independent_appointments_customer_or_provider_read
 on public.independent_appointments for select to authenticated
 using (customer_id=(select auth.uid()) or public.provider_account_has_access(provider_account_id));

create policy independent_slot_holds_customer_or_provider_read
 on public.independent_appointment_slot_holds for select to authenticated
 using (customer_id=(select auth.uid()) or public.provider_account_has_access(provider_account_id));

create policy independent_appointment_events_customer_or_provider_read
 on public.independent_appointment_events for select to authenticated
 using (
   exists (
     select 1 from public.independent_appointments a
     where a.id=independent_appointment_events.independent_appointment_id
       and (a.customer_id=(select auth.uid()) or public.provider_account_has_access(a.provider_account_id))
   )
 );

create or replace function private.prevent_independent_appointment_event_mutation()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin
 raise exception 'Independent appointment events are append-only';
end;
$$;
revoke all on function private.prevent_independent_appointment_event_mutation() from public, anon, authenticated;
create trigger independent_appointment_events_immutable
 before update or delete on public.independent_appointment_events
 for each row execute function private.prevent_independent_appointment_event_mutation();

create trigger independent_appointments_touch_updated_at
 before update on public.independent_appointments
 for each row execute function public.touch_professional_updated_at();
create trigger independent_slot_holds_touch_updated_at
 before update on public.independent_appointment_slot_holds
 for each row execute function public.touch_professional_updated_at();
