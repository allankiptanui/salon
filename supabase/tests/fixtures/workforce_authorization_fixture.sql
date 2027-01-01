-- Disposable PostgreSQL fixture for the current workforce authorization RPCs.
-- Base objects are a deliberately narrow schema slice matching the live columns and
-- constraints referenced by the RPCs. The RPC bodies are loaded unchanged from the
-- canonical forward migrations below; do not copy or hand-edit their definitions here.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- The production migration schedules a cron job. The fixture only needs the
-- scheduler API symbol; worker execution is covered by a later acceptance gate.
CREATE SCHEMA cron;
CREATE FUNCTION cron.schedule(text, text, text)
RETURNS bigint
LANGUAGE sql
AS $cron_stub$
  SELECT 1::bigint
$cron_stub$;

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END
$roles$;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  email text,
  full_name text,
  phone text,
  role text NOT NULL DEFAULT 'customer',
  suspended_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  global_suspension_reason text,
  global_suspended_by uuid REFERENCES public.profiles(id)
);

CREATE TABLE public.salons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'KES',
  timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.salon_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  code text NOT NULL,
  address text,
  phone text,
  timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  active boolean NOT NULL DEFAULT true,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, id),
  UNIQUE (salon_id, code)
);

CREATE TABLE public.salon_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','manager','receptionist','staff')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, user_id)
);

CREATE TABLE public.staff_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  bio text,
  active boolean NOT NULL DEFAULT true,
  photo_path text,
  salon_id uuid NOT NULL REFERENCES public.salons(id),
  branch_id uuid,
  UNIQUE (salon_id, user_id),
  CONSTRAINT staff_profiles_branch_fk
    FOREIGN KEY (salon_id, branch_id) REFERENCES public.salon_branches(salon_id, id)
);

CREATE TABLE public.salon_branch_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  user_id uuid NOT NULL,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, branch_id, user_id),
  CONSTRAINT salon_branch_assignments_branch_fk
    FOREIGN KEY (salon_id, branch_id) REFERENCES public.salon_branches(salon_id, id) ON DELETE CASCADE,
  CONSTRAINT salon_branch_assignments_member_fk
    FOREIGN KEY (salon_id, user_id) REFERENCES public.salon_memberships(salon_id, user_id) ON DELETE CASCADE
);

CREATE TABLE public.staff_hours (
  staff_id uuid NOT NULL REFERENCES public.profiles(id),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  salon_id uuid NOT NULL REFERENCES public.salons(id),
  branch_id uuid REFERENCES public.salon_branches(id),
  CHECK (end_time > start_time),
  UNIQUE (salon_id, staff_id, branch_id, weekday)
);

CREATE TABLE public.staff_time_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id),
  branch_id uuid NOT NULL REFERENCES public.salon_branches(id),
  staff_id uuid NOT NULL REFERENCES public.profiles(id),
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_out_at timestamptz,
  break_minutes integer NOT NULL DEFAULT 0 CHECK (break_minutes BETWEEN 0 AND 1440),
  recorded_by uuid NOT NULL REFERENCES public.profiles(id),
  correction_reason text,
  approved_by uuid REFERENCES public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  break_started_at timestamptz,
  ready_for_bookings_at timestamptz DEFAULT now(),
  CHECK (clock_out_at IS NULL OR clock_out_at > clock_in_at)
);

CREATE TABLE public.salon_customers (
  salon_id uuid NOT NULL REFERENCES public.salons(id),
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (salon_id, customer_id)
);

CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id),
  branch_id uuid NOT NULL REFERENCES public.salon_branches(id),
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  staff_id uuid NOT NULL REFERENCES public.profiles(id),
  status text NOT NULL,
  payment_status text NOT NULL DEFAULT 'paid',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  arrived_at timestamptz,
  service_started_at timestamptz,
  service_ended_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION public.setting_int_for_salon(uuid, text, integer)
RETURNS integer
LANGUAGE sql
STABLE
AS $setting_stub$
  SELECT $3
$setting_stub$;

CREATE TABLE public.staff_time_breaks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.salon_branches(id),
  staff_id uuid NOT NULL REFERENCES public.profiles(id),
  time_entry_id uuid NOT NULL REFERENCES public.staff_time_entries(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  started_by uuid NOT NULL REFERENCES public.profiles(id),
  ended_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at > started_at)
);

CREATE TABLE public.audit_logs (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES public.profiles(id),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  salon_id uuid NOT NULL REFERENCES public.salons(id)
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  title text NOT NULL,
  body text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  salon_id uuid NOT NULL REFERENCES public.salons(id),
  event_class text NOT NULL DEFAULT 'transactional'
);

-- These are the production migrations that currently define the RPCs. Applying them
-- after the base schema preserves the function source verbatim and also applies the
-- real request-table constraints and indexes used by the RPC implementations.
\ir ../../migrations/20261208214621_workforce_early_start_break_policy.sql
\ir ../../migrations/20261209000005_break_extension_manager_approval.sql
\ir ../../migrations/20261209000605_harden_break_extension_reviewer.sql
\ir ../../migrations/20261229100000_workforce_attendance_branch_and_self_review_guards_v1.sql
\ir ../../migrations/20270101150000_manager_approved_stylist_early_start_and_service_attendance_guard_v1.sql

DO $assert_rpc_definitions$
BEGIN
  IF to_regprocedure('public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text,integer)') IS NULL THEN
    RAISE EXCEPTION 'missing seven-argument attendance RPC';
  END IF;
  IF to_regprocedure('public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'missing six-argument attendance compatibility wrapper';
  END IF;
  IF to_regprocedure('public.request_staff_break_extension_for_salon(uuid,uuid,uuid,integer,text,text)') IS NULL THEN
    RAISE EXCEPTION 'missing break-extension request RPC';
  END IF;
  IF to_regprocedure('public.review_staff_break_extension_for_salon(uuid,uuid,uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'missing break-extension review RPC';
  END IF;
  IF to_regprocedure('public.submit_staff_early_start_for_salon(uuid,uuid,uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'missing early-start submission RPC';
  END IF;
  IF to_regprocedure('public.review_staff_early_start_for_salon(uuid,uuid,uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'missing early-start review RPC';
  END IF;
END
$assert_rpc_definitions$;
