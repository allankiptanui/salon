import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const usageRecorder = readFileSync('lib/subscriptions/usage-metering.ts', 'utf8');
const migration = readFileSync(
  'supabase/migrations/20261220000000_atomic_subscription_usage_metering_v1.sql',
  'utf8'
);

describe('atomic subscription usage metering', () => {
  it('validates request identity and provider context before service-role RPC use', () => {
    expect(usageRecorder).toContain('requestDb.auth.getUser()');
    expect(usageRecorder).toContain('getProviderEntitlementContext(input.providerAccountId)');
    expect(usageRecorder.indexOf('if (!context.ok)')).toBeLessThan(
      usageRecorder.indexOf("admin().rpc(")
    );
    expect(usageRecorder).toContain('p_actor_id: user.id');
  });

  it('uses the signed subscription period and validates usage inputs', () => {
    expect(usageRecorder).toContain('Number.isFinite(input.delta)');
    expect(usageRecorder).toContain("['trialing', 'active', 'past_due', 'grace_period']");
    expect(usageRecorder).toContain('input.subscriptionId !== subscription.id');
  });

  it('protects the idempotency ledger and atomically increments the usage row', () => {
    expect(migration).toContain('unique (provider_account_id, idempotency_key)');
    expect(migration).toContain('on conflict (provider_account_id, idempotency_key) do nothing');
    expect(migration).toContain('usage_event_idempotency_conflict');
    expect(migration).toContain(
      'used_value = public.subscription_usage.used_value + excluded.used_value'
    );
    expect(migration).toContain('was_duplicate boolean');
  });

  it('keeps the database RPC unavailable to browser roles and does not enforce limits', () => {
    expect(migration).toContain('revoke all on table private.subscription_usage_events');
    expect(migration).toContain('from public, anon, authenticated');
    expect(migration).toContain('to service_role');
    expect(migration).not.toContain('if v_used_value + p_delta > p_limit_snapshot');
    expect(migration).not.toContain('raise exception \'subscription_limit_exceeded\'');
  });
});
