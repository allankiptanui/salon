-- Incoming staff member acknowledgement for receptionist shift handovers.
begin;
alter table public.reception_shift_handovers
  add column if not exists acknowledged_by uuid references public.profiles(id),
  add column if not exists acknowledged_at timestamptz;
create index if not exists reception_shift_handovers_pending_ack_idx
  on public.reception_shift_handovers(salon_id,branch_id,created_at desc)
  where acknowledged_at is null;
commit;
