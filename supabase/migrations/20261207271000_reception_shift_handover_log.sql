-- Durable receptionist shift handovers, scoped to salon and branch.
begin;
create table if not exists public.reception_shift_handovers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  created_by uuid not null references public.profiles(id),
  handover_to text,
  notes text not null check (length(trim(notes)) between 10 and 2000),
  open_queue_count integer not null default 0 check (open_queue_count between 0 and 10000),
  pending_appointment_count integer not null default 0 check (pending_appointment_count between 0 and 10000),
  cash_variance numeric(12,2) not null default 0 check (abs(cash_variance)<=10000000),
  created_at timestamptz not null default now(),
  constraint reception_shift_handovers_branch_fk
    foreign key (salon_id,branch_id) references public.salon_branches(salon_id,id)
);
create index if not exists reception_shift_handovers_branch_created_idx
  on public.reception_shift_handovers(salon_id,branch_id,created_at desc);
alter table public.reception_shift_handovers enable row level security;
revoke all on public.reception_shift_handovers from public,anon,authenticated;
grant select,insert on public.reception_shift_handovers to service_role;
commit;
