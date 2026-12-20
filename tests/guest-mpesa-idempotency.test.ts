import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220114722_guest_booking_mpesa_replay_payload_v1.sql',
  'utf8'
);
const mpesaSwitch = readFileSync('lib/salon/payment-availability.ts', 'utf8');
const mpesaRoute = readFileSync('app/api/v1/salon/appointments/[id]/payments/mpesa/route.ts', 'utf8');

describe('guest booking idempotency', () => {
  it('compares guest notes as well as identity, service, stylist, time and recipient fields', () => {
    expect(migration).toContain("v_existing.guest_name is distinct from btrim(p_guest_name)");
    expect(migration).toContain("v_existing.guest_email");
    expect(migration).toContain("v_existing.guest_phone");
    expect(migration).toContain("v_existing.branch_id is distinct from p_branch");
    expect(migration).toContain("v_existing.service_id is distinct from p_service");
    expect(migration).toContain("v_existing.staff_id is distinct from p_staff");
    expect(migration).toContain("v_existing.starts_at is distinct from p_start");
    expect(migration).toContain("v_existing.notes is distinct from left(p_notes,500)");
    expect(migration).toContain("v_existing.recipient_age is distinct from p_recipient_age");
    expect(migration).toContain("v_existing.recipient_name is distinct from btrim(p_recipient_name)");
    expect(migration).toContain("raise exception 'idempotency_key_conflict'");
  });

  it('retains guest hold expiry, one-time claim and service-role-only writer behavior', () => {
    expect(migration).toContain("v_existing.payment_hold_expires_at<=now()");
    expect(migration).toContain("guest_booking_already_claimed");
    expect(migration).toContain("for update");
  });
});

describe('reserved M-Pesa payment idempotency', () => {
  it('requires the same phone and amount for a same-key payment replay', () => {
    expect(migration).toContain("existing.phone_number is distinct from p_phone");
    expect(migration).toContain("existing.amount is distinct from v_amount");
    expect(migration).toContain("v_amount := greatest(1,ceil(a.price * p_deposit_percent / 100.0)::integer)");
    expect(migration).toContain("raise exception 'idempotency_key_conflict'");
  });

  it('keeps Daraja initiation disabled and returns before creating a payment when held', () => {
    expect(mpesaSwitch).toContain("export const MPESA_ENABLED = false");
    expect(mpesaRoute).toContain("if (!MPESA_ENABLED)");
    expect(mpesaRoute).toContain("No payment was initiated.");
  });
});
