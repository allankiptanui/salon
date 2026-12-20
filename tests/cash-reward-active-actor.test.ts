import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220120905_cash_reward_writer_active_actor_guard_v1.sql',
  'utf8'
);

describe('cash and reward administrative writer actor checks', () => {
  it('requires active profiles before cash drawer and expense approvals', () => {
    const profileChecks = migration.match(/p\.id = p_actor AND p\.suspended_at IS NULL AND p\.deleted_at IS NULL/g) ?? [];
    expect(profileChecks).toHaveLength(3);
    expect(migration).toContain('public.decide_cash_drawer_open_request_for_salon');
    expect(migration).toContain('public.decide_cash_expense_request_for_salon');
    expect(migration).toContain('public.review_customer_reward_redemption_for_salon');
  });

  it('preserves manager/admin role checks and manager branch scope', () => {
    expect(migration).toContain("coalesce(v_role, '') NOT IN ('manager', 'admin')");
    expect(migration).toContain("coalesce(v_role, '') NOT IN ('manager', 'admin', 'owner')");
    expect(migration).toContain("ARRAY['manager']");
    expect(migration).toContain('public.salon_branch_assignments');
    expect(migration).toContain('cannot_self_approve');
  });

  it('keeps cash, notification, reward refund and audit side effects transactional', () => {
    expect(migration).toContain('public.cash_drawer_entries');
    expect(migration).toContain('public.customer_loyalty_transactions');
    expect(migration).toContain('public.customer_loyalty_accounts');
    expect(migration).toContain('public.notifications');
    expect(migration).toContain('public.audit_logs');
  });

  it('retains service-role-only execution and hardens the search path', () => {
    expect(migration.match(/SET search_path TO ''/g) ?? []).toHaveLength(3);
    expect(migration).toContain('FROM PUBLIC, anon, authenticated, service_role');
    expect(migration).toContain('TO service_role');
  });
});
