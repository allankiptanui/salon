import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220124448_independent_refund_parent_payment_serialization_v1.sql',
  'utf8'
);

describe('independent payment refund parent-row serialization', () => {
  it('locks the captured payment before checking aggregate reserved refunds on insert', () => {
    const insertBranch = migration.split('ELSE')[0];
    expect(insertBranch).toContain('FROM public.independent_appointment_payments');
    expect(insertBranch).toContain('WHERE id = NEW.payment_id');
    expect(insertBranch).toContain('FOR UPDATE');
    expect(insertBranch).toContain('FROM public.independent_appointment_refunds');
    expect(insertBranch).toContain("status IN ('requested', 'processing', 'succeeded')");
    expect(insertBranch).toContain('refund_exceeds_remaining_captured_amount');
  });

  it('serializes refund status transitions against new refund requests', () => {
    const updateBranch = migration.split('ELSE')[1];
    expect(updateBranch).toContain('FROM public.independent_appointment_payments');
    expect(updateBranch).toContain('WHERE id = NEW.payment_id');
    expect(updateBranch).toContain('FOR UPDATE');
    expect(updateBranch).toContain('refund_snapshot_immutable');
    expect(updateBranch).toContain('invalid_refund_status_transition');
  });

  it('preserves the trigger security-definer context and controlled search path', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain("SET search_path TO 'pg_catalog', 'public', 'auth', 'private'");
  });
});
