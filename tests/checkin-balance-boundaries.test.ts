import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220114230_qr_checkin_and_balance_payment_boundary_v1.sql',
  'utf8'
);
const balanceRoute = readFileSync(
  'app/api/v1/salon/appointments/[id]/payments/balance/route.ts',
  'utf8'
);

describe('public QR check-in concurrency', () => {
  it('serializes same-branch idempotency keys before the existing-row lookup', () => {
    const branchResolved = migration.indexOf("if not found then raise exception 'invalid_or_revoked_qr'");
    const lock = migration.indexOf("pg_advisory_xact_lock");
    const replayLookup = migration.indexOf("where e.branch_id=v_qr.branch_id and e.idempotency_key=p_idempotency_key");
    const counterWrite = migration.indexOf("insert into public.walk_in_queue_counters");
    expect(branchResolved).toBeGreaterThanOrEqual(0);
    expect(lock).toBeGreaterThan(branchResolved);
    expect(replayLookup).toBeGreaterThan(lock);
    expect(counterWrite).toBeGreaterThan(replayLookup);
  });

  it('retains request fingerprint conflict detection and queue uniqueness', () => {
    expect(migration).toContain("v_existing.request_fingerprint <> p_request_fingerprint");
    expect(migration).toContain("raise exception 'idempotency_key_conflict'");
    expect(migration).toContain("on conflict(branch_id,queue_date) do update");
  });
});

describe('salon balance payment branch authorization', () => {
  it('checks manager/receptionist branch assignment after locking the appointment and before replay/write', () => {
    const appointmentLock = migration.indexOf("where id=p_appointment and salon_id=p_salon for update");
    const branchCheck = migration.indexOf("from public.salon_branch_assignments ba");
    const replayLookup = migration.indexOf("from public.salon_payments");
    expect(appointmentLock).toBeGreaterThanOrEqual(0);
    expect(branchCheck).toBeGreaterThan(appointmentLock);
    expect(migration).toContain("ba.branch_id=a.branch_id");
    expect(migration).toContain("ba.user_id=p_actor");
    expect(migration).toContain("ba.active");
    expect(migration).toContain("for share");
    expect(migration).toContain("raise exception 'branch_forbidden'");
    expect(replayLookup).toBeGreaterThan(branchCheck);
  });

  it('preserves route-level branch checks and reports database branch denial clearly', () => {
    expect(balanceRoute).toContain("session.branchIds.includes(appointment.branch_id)");
    expect(balanceRoute).toContain("message.includes('branch_forbidden')");
  });

  it('keeps both security-definer writers on an empty search path', () => {
    expect(migration.match(/SET search_path TO ''/g)?.length).toBe(2);
  });
});
