-- 0008: M-PESA payment attempts. Apply in the existing Supabase SQL Editor before using the payment endpoints.
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null default 'mpesa' check (provider in ('mpesa','bank_transfer')),
  amount integer not null check (amount > 0),
  phone text,
  status text not null default 'pending' check (status in ('pending','success','failed','cancelled')),
  merchant_request_id text,
  checkout_request_id text unique,
  mpesa_receipt text unique,
  result_code integer,
  result_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_transactions_appointment on public.payment_transactions(appointment_id, created_at desc);
create index if not exists payment_transactions_customer on public.payment_transactions(customer_id, created_at desc);
alter table public.payment_transactions enable row level security;
revoke all on public.payment_transactions from public, anon, authenticated;
grant all on public.payment_transactions to service_role;
