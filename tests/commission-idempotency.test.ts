import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const adjustmentMigration = readFileSync(
  'supabase/migrations/20261220113212_commission_idempotency_conflict_hardening_v1.sql',
  'utf8'
);
const payoutMigration = adjustmentMigration;
const adjustmentRoute = readFileSync('app/api/v1/salon/commissions/adjustments/route.ts', 'utf8');
const workforceRoute = readFileSync('app/api/v1/salon/workforce/route.ts', 'utf8');

describe('commission adjustment idempotency contract', () => {
  it('replays only an identical adjustment payload', () => {
    expect(adjustmentMigration).toContain("v_existing_ledger is distinct from p_ledger");
    expect(adjustmentMigration).toContain("v_existing_amount is distinct from p_amount");
    expect(adjustmentMigration).toContain("v_existing_type is distinct from p_type");
    expect(adjustmentMigration).toContain("pg_catalog.btrim(v_existing_reason) is distinct from v_reason");
    expect(adjustmentMigration).toContain("raise exception 'idempotency_key_conflict'");
    expect(adjustmentMigration).toContain("pg_advisory_xact_lock");
  });

  it('keeps adjustment writes behind the service-role-only RPC boundary', () => {
    expect(adjustmentMigration).toMatch(/set\\s+search_path\\s*=\\s*''/i);
    expect(adjustmentMigration).toContain("from public, anon, authenticated");
    expect(adjustmentMigration).toContain("to service_role");
    expect(adjustmentRoute).toContain("idempotency_key_conflict");
  });
});

describe('commission payout idempotency contract', () => {
  it('replays only when target, method and normalized reference match', () => {
    expect(payoutMigration).toContain("v_existing_ledger is distinct from p_ledger");
    expect(payoutMigration).toContain("v_existing_adjustment is distinct from p_adjustment");
    expect(payoutMigration).toContain("v_existing_method is distinct from p_method");
    expect(payoutMigration).toContain("pg_catalog.btrim(v_existing_reference) is distinct from v_reference");
    expect(payoutMigration).toContain("raise exception 'payout_idempotency_conflict'");
  });

  it('locks the financial source and scopes duplicate-target checks to the salon', () => {
    expect(payoutMigration).toContain("where id = p_ledger and salon_id = p_salon");
    expect(payoutMigration).toContain("where id = p_adjustment and salon_id = p_salon");
    expect(payoutMigration).toContain("where p.salon_id = p_salon and p.commission_ledger_id = p_ledger");
    expect(payoutMigration).toContain("where p.salon_id = p_salon and p.commission_adjustment_id = p_adjustment");
    expect(payoutMigration).toContain("raise exception 'payout_already_recorded'");
    expect(payoutMigration).toContain("for update");
  });

  it('keeps payout side effects in the transaction and preserves restricted execution', () => {
    expect(payoutMigration).toContain("insert into public.cash_drawer_entries");
    expect(payoutMigration).toContain("insert into public.audit_logs");
    expect(payoutMigration).toContain("insert into public.notifications");
    expect(payoutMigration).toContain("from public, anon, authenticated");
    expect(payoutMigration).toContain("to service_role");
    expect(adjustmentRoute).toContain("payout_already_recorded");
    expect(workforceRoute).toContain("payout_already_recorded");
  });
});
