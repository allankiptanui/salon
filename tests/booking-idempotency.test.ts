import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220113745_salon_booking_idempotency_payload_integrity_v1.sql',
  'utf8'
);
const customerBookingRoute = readFileSync('app/api/v1/salon/appointments/route.ts', 'utf8');
const walkInBookingRoute = readFileSync('app/api/v1/salon/walk-ins/route.ts', 'utf8');

describe('salon customer booking idempotency', () => {
  it('serializes same-customer booking keys and compares the full booking payload', () => {
    expect(migration).toContain("hashtextextended(p_customer::text || ':salon-booking:' || p_key, 0)");
    expect(migration).toContain("v_existing.salon_id is distinct from p_salon");
    expect(migration).toContain("v_existing.branch_id is distinct from p_branch");
    expect(migration).toContain("v_existing.service_id is distinct from p_service");
    expect(migration).toContain("v_existing.staff_id is distinct from p_staff");
    expect(migration).toContain("v_existing.starts_at is distinct from p_start");
    expect(migration).toContain("v_existing.notes is distinct from left(p_notes,500)");
    expect(migration).toContain("v_existing.recipient_age is not null");
    expect(migration).toContain("v_existing.recipient_name is not null");
  });

  it('checks recipient name and age before returning an age-priced booking replay', () => {
    expect(migration).toContain("v_existing.recipient_age is distinct from p_recipient_age");
    expect(migration).toContain("v_existing.recipient_name is distinct from trim(p_recipient_name)");
    expect(migration).toContain("v_existing.notes is distinct from left(p_notes,500)");
    expect(migration).toContain("return v_existing.id");
    expect(customerBookingRoute).toContain("idempotency_key_conflict");
  });
});

describe('salon walk-in booking idempotency', () => {
  it('includes branch, service, stylist, time and normalized walk-in notes', () => {
    expect(migration).toContain("v_existing.branch_id is distinct from p_branch");
    expect(migration).toContain("v_existing.service_id is distinct from p_service");
    expect(migration).toContain("v_existing.staff_id is distinct from p_staff");
    expect(migration).toContain("v_existing.starts_at is distinct from p_start");
    expect(migration).toContain("v_existing.notes is distinct from left('Walk-in · '||coalesce(p_notes,''),500)");
  });

  it('checks age and recipient name and revalidates actor/branch authority before replay', () => {
    expect(migration).toContain("v_existing.recipient_age is distinct from p_recipient_age");
    expect(migration).toContain("v_existing.recipient_name is distinct from trim(p_recipient_name)");
    expect(migration).toContain("v_role in ('manager','receptionist')");
    expect(migration).toContain("from public.salon_branch_assignments");
    expect(migration).toContain("from public.salon_customers");
    expect(walkInBookingRoute).toContain("idempotency_key_conflict");
  });

  it('uses an empty search path and transaction-scoped locks for the booking writers', () => {
    expect(migration.match(/SET search_path TO ''/g)?.length).toBe(4);
    expect(migration.match(/pg_advisory_xact_lock/g)?.length).toBeGreaterThanOrEqual(4);
  });
});
