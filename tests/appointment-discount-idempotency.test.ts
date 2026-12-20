import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220115344_appointment_discount_idempotency_payload_v1.sql',
  'utf8'
);
const route = readFileSync('app/api/v1/salon/discounts/apply/route.ts', 'utf8');

describe('appointment discount idempotency', () => {
  it('serializes salon-scoped keys before looking up an existing discount', () => {
    const lock = migration.indexOf('pg_advisory_xact_lock');
    const lookup = migration.indexOf('from public.appointment_discounts');
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lookup).toBeGreaterThan(lock);
    expect(migration).toContain("hashtextextended(p_salon::text || ':appointment-discount:' || p_idempotency_key, 0)");
  });

  it('replays only the same appointment, rule and normalized reason', () => {
    expect(migration).toContain('v_existing.appointment_id is distinct from p_appointment');
    expect(migration).toContain('v_existing.rule_id is distinct from p_rule');
    expect(migration).toContain('v_existing.reason is distinct from trim(p_reason)');
    expect(migration).toContain("raise exception 'idempotency_key_conflict'");
    expect(route).toContain("m.includes('idempotency_key_conflict')");
  });

  it('preserves the discount writer security boundary and unique index contract', () => {
    expect(migration).toContain("SET search_path TO ''");
    expect(migration).toContain('from public.appointment_discounts');
    expect(migration).toContain('insert into public.appointment_discounts');
    expect(migration).toContain('update public.appointments');
    expect(migration).toContain('insert into public.audit_logs');
  });
});
