-- Durable record for professional-signup Auth identities that could not be
-- be removed during compensating rollback. No client role can read or mutate it.
-- This queue is intentionally not FK-bound to auth.users so it survives cleanup.

create table if not exists public.professional_signup_auth_cleanup_queue (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique,
  correlation_id uuid not null,
  failure_stage text not null
    check (failure_stage in ('email_verification_configuration', 'consent_persistence', 'application_initialization')),
  cleanup_error_code text not null
    check (cleanup_error_code ~ '^[a-zA-Z0-9_.:-]{1,80}$'),
  status text not null default 'pending'
    check (status in ('pending', 'resolved', 'abandoned')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'resolved' and resolved_at is not null)
    or (status <> 'resolved' and resolved_at is null)
  )
);

create index if not exists professional_signup_auth_cleanup_due_idx
  on public.professional_signup_auth_cleanup_queue (next_attempt_at, created_at)
  where status = 'pending';

alter table public.professional_signup_auth_cleanup_queue enable row level security;
revoke all on table public.professional_signup_auth_cleanup_queue from public, anon, authenticated;
grant all on table public.professional_signup_auth_cleanup_queue to service_role;

comment on table public.professional_signup_auth_cleanup_queue is
  'Service-role-only durable reconciliation records for professional signup Auth identities whose compensating deletion failed. Contains no email, phone, credentials or request payload. A separate retry worker is required; this table alone does not perform cleanup.';
