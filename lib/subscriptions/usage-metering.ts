import 'server-only';

import { admin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { getProviderEntitlementContext } from './entitlements';

export type RecordProviderUsageInput = {
  providerAccountId: string;
  subscriptionId: string;
  featureKey: string;
  periodStart: string;
  periodEnd: string;
  delta: number;
  idempotencyKey: string;
  limitSnapshot?: number | null;
};

export type RecordProviderUsageResult =
  | { ok: true; usageId: string; usedValue: number; wasDuplicate: boolean }
  | {
      ok: false;
      reason:
        | 'unauthenticated'
        | 'provider_membership_required'
        | 'subscription_period_unavailable'
        | 'invalid_usage_values'
        | 'usage_record_failed';
    };

/**
 * Records one usage event after resolving the caller's active provider
 * membership in the request context. The database RPC repeats the membership,
 * profile, provider and subscription-period checks before the atomic write.
 *
 * The RPC is service-role-only. Never call it from a browser or pass an actor
 * identifier supplied by the caller.
 */
export async function recordProviderSubscriptionUsage(
  input: RecordProviderUsageInput
): Promise<RecordProviderUsageResult> {
  if (
    !Number.isFinite(input.delta) ||
    input.delta <= 0 ||
    (input.limitSnapshot !== undefined &&
      input.limitSnapshot !== null &&
      (!Number.isFinite(input.limitSnapshot) || input.limitSnapshot < 0)) ||
    !input.featureKey.trim() ||
    !input.idempotencyKey.trim()
  ) {
    return { ok: false, reason: 'invalid_usage_values' };
  }

  const requestDb = await createClient();
  const {
    data: { user },
    error: authError
  } = await requestDb.auth.getUser();

  if (authError || !user) {
    return { ok: false, reason: 'unauthenticated' };
  }

  const context = await getProviderEntitlementContext(input.providerAccountId);
  if (!context.ok) {
    return { ok: false, reason: 'provider_membership_required' };
  }

  const subscription = context.subscription;
  if (
    !subscription ||
    !['trialing', 'active', 'past_due', 'grace_period'].includes(subscription.status) ||
    !subscription.currentPeriodStart ||
    !subscription.currentPeriodEnd ||
    new Date(input.periodStart).getTime() !==
      new Date(subscription.currentPeriodStart).getTime() ||
    new Date(input.periodEnd).getTime() !==
      new Date(subscription.currentPeriodEnd).getTime() ||
    input.subscriptionId !== subscription.id
  ) {
    return { ok: false, reason: 'subscription_period_unavailable' };
  }

  // This service-role RPC is reached only after request-bound identity and
  // provider membership have been checked; the database repeats those checks.
  const { data, error } = await admin().rpc(
    'record_provider_subscription_usage_event',
    {
      p_actor_id: user.id,
      p_provider_account_id: input.providerAccountId,
      p_subscription_id: input.subscriptionId,
      p_feature_key: input.featureKey,
      p_period_start: input.periodStart,
      p_period_end: input.periodEnd,
      p_delta: input.delta,
      p_idempotency_key: input.idempotencyKey,
      p_limit_snapshot: input.limitSnapshot ?? null
    }
  );

  if (error || !data?.[0]) {
    return { ok: false, reason: 'usage_record_failed' };
  }

  return {
    ok: true,
    usageId: data[0].usage_id,
    usedValue: Number(data[0].used_value),
    wasDuplicate: Boolean(data[0].was_duplicate)
  };
}
