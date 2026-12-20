import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const usageRecorder = readFileSync('lib/subscriptions/usage-metering.ts', 'utf8');

describe('subscription usage metering wrapper', () => {
  it('validates request identity and provider context before service-role RPC use', () => {
    expect(usageRecorder).toContain('requestDb.auth.getUser()');
    expect(usageRecorder).toContain('getProviderEntitlementContext(input.providerAccountId)');
    expect(usageRecorder.indexOf('if (!context.ok)')).toBeLessThan(
      usageRecorder.indexOf("admin().rpc(")
    );
    expect(usageRecorder).toContain('p_actor_id: user.id');
  });

  it('uses the resolved subscription period and validates usage inputs', () => {
    expect(usageRecorder).toContain('Number.isFinite(input.delta)');
    expect(usageRecorder).toContain("['trialing', 'active', 'past_due', 'grace_period']");
    expect(usageRecorder).toContain('input.subscriptionId !== subscription.id');
  });

  it('returns the database idempotency result without applying client-side limits', () => {
    expect(usageRecorder).toContain('wasDuplicate: Boolean(data[0].was_duplicate)');
    expect(usageRecorder).toContain('usage_record_failed');
    expect(usageRecorder).not.toContain('subscription_limit_exceeded');
    expect(usageRecorder).not.toContain('if (usedValue + input.delta');
  });
});
