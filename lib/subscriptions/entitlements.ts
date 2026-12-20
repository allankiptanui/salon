import 'server-only';

import { admin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { classifySubscriptionFeature } from './feature-policy';

export type EntitlementFeature = {
  key: string;
  value: unknown;
  classification: ReturnType<typeof classifySubscriptionFeature>;
  enforced: false;
  effectiveFrom: string;
  effectiveUntil: string | null;
};

export type EntitlementUsage = {
  featureKey: string;
  usedValue: number;
  limitSnapshot: number | null;
  periodStart: string;
  periodEnd: string;
};

export type ProviderEntitlementContext = {
  ok: true;
  providerAccountId: string;
  providerType: 'salon' | 'independent';
  enforcementMode: 'compatibility';
  enforcementEnabled: false;
  subscription: null | {
    id: string;
    status: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    trialEndsAt: string | null;
    graceEndsAt: string | null;
  };
  features: EntitlementFeature[];
  usage: EntitlementUsage[];
};

export type EntitlementResolutionError =
  | 'unauthenticated'
  | 'invalid_provider_account'
  | 'provider_membership_required'
  | 'provider_account_unavailable'
  | 'profile_unavailable'
  | 'entitlement_context_unavailable';

export type ProviderEntitlementResolution =
  | ProviderEntitlementContext
  | { ok: false; reason: EntitlementResolutionError };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CURRENT_SUBSCRIPTION_STATUSES = [
  'pending',
  'trialing',
  'active',
  'past_due',
  'grace_period',
  'incomplete'
];

/**
 * Resolves a provider's subscription snapshot after validating the signed-in
 * user's active membership. This is an observation layer only: it deliberately
 * never grants or denies application features.
 *
 * Do not use client-supplied roles, user metadata, or a service-role query
 * before the request-bound membership check has succeeded.
 */
export async function getProviderEntitlementContext(
  providerAccountId: string
): Promise<ProviderEntitlementResolution> {
  if (!UUID.test(providerAccountId)) {
    return { ok: false, reason: 'invalid_provider_account' };
  }

  const requestDb = await createClient();
  const { data: { user }, error: authError } = await requestDb.auth.getUser();
  if (authError || !user) {
    return { ok: false, reason: 'unauthenticated' };
  }

  const [
    { data: independentMemberships, error: independentError },
    { data: salonMemberships, error: salonError }
  ] = await Promise.all([
    requestDb.from('provider_account_memberships')
      .select('id')
      .eq('provider_account_id', providerAccountId)
      .eq('user_id', user.id)
      .eq('active', true)
      .limit(1),
    requestDb.from('salon_memberships')
      .select('salon_id')
      .eq('user_id', user.id)
      .eq('active', true)
  ]);

  if (independentError || salonError) {
    return { ok: false, reason: 'provider_membership_required' };
  }

  const hasIndependentMembership = (independentMemberships ?? []).length > 0;
  const salonIds = (salonMemberships ?? []).map(row => row.salon_id);
  const { data: salonProviderAccount, error: salonAccountError } = salonIds.length
    ? await requestDb.from('provider_accounts')
        .select('id')
        .eq('id', providerAccountId)
        .in('salon_id', salonIds)
        .eq('provider_type', 'salon')
        .limit(1)
        .maybeSingle()
    : { data: null, error: null };

  if (salonAccountError) {
    return { ok: false, reason: 'provider_membership_required' };
  }

  const hasSalonMembership = Boolean(salonProviderAccount);
  if (!hasIndependentMembership && !hasSalonMembership) {
    return { ok: false, reason: 'provider_membership_required' };
  }

  // Service-role reads begin only after the request-bound membership check.
  const privilegedDb = admin();
  const [
    { data: account, error: accountError },
    { data: profile, error: profileError }
  ] = await Promise.all([
    privilegedDb.from('provider_accounts')
      .select('id,provider_type,salon_id,status')
      .eq('id', providerAccountId)
      .maybeSingle(),
    privilegedDb.from('profiles')
      .select('id,suspended_at,deleted_at')
      .eq('id', user.id)
      .maybeSingle()
  ]);

  if (profileError || !profile || profile.suspended_at || profile.deleted_at) {
    return { ok: false, reason: 'profile_unavailable' };
  }
  if (accountError || !account || account.status !== 'active') {
    return { ok: false, reason: 'provider_account_unavailable' };
  }
  if (
    (account.provider_type === 'independent' && !hasIndependentMembership) ||
    (account.provider_type === 'salon' && !hasSalonMembership) ||
    (account.provider_type !== 'salon' && account.provider_type !== 'independent')
  ) {
    return { ok: false, reason: 'provider_membership_required' };
  }

  const { data: subscriptions, error: subscriptionError } = await privilegedDb
    .from('provider_subscriptions')
    .select('id,status,current_period_start,current_period_end,trial_ends_at,grace_ends_at')
    .eq('provider_account_id', providerAccountId)
    .in('status', CURRENT_SUBSCRIPTION_STATUSES)
    .order('created_at', { ascending: false })
    .limit(1);

  if (subscriptionError) {
    return { ok: false, reason: 'entitlement_context_unavailable' };
  }

  const current = subscriptions?.[0] ?? null;
  if (!current) {
    return {
      ok: true,
      providerAccountId,
      providerType: account.provider_type,
      enforcementMode: 'compatibility',
      enforcementEnabled: false,
      subscription: null,
      features: [],
      usage: []
    };
  }

  const now = new Date().toISOString();
  const [
    { data: snapshots, error: snapshotError },
    { data: usageRows, error: usageError },
    { data: featureDefinitions, error: featureDefinitionError }
  ] = await Promise.all([
    privilegedDb.from('provider_subscription_entitlements')
      .select('feature_key,feature_value,effective_from,effective_until')
      .eq('provider_account_id', providerAccountId)
      .eq('subscription_id', current.id)
      .lte('effective_from', now)
      .or(`effective_until.is.null,effective_until.gt.${now}`)
      .order('feature_key'),
    privilegedDb.from('subscription_usage')
      .select('feature_key,used_value,limit_snapshot,period_start,period_end')
      .eq('provider_account_id', providerAccountId)
      .eq('subscription_id', current.id)
      .lte('period_start', now)
      .gt('period_end', now)
      .order('feature_key'),
    privilegedDb.from('subscription_features')
      .select('feature_key,commercial_classification')
  ]);

  if (snapshotError || usageError || featureDefinitionError) {
    return { ok: false, reason: 'entitlement_context_unavailable' };
  }

  const classifications = new Map(
    (featureDefinitions ?? []).map(feature => [
      feature.feature_key,
      feature.commercial_classification
    ])
  );

  return {
    ok: true,
    providerAccountId,
    providerType: account.provider_type,
    enforcementMode: 'compatibility',
    enforcementEnabled: false,
    subscription: {
      id: current.id,
      status: current.status,
      currentPeriodStart: current.current_period_start,
      currentPeriodEnd: current.current_period_end,
      trialEndsAt: current.trial_ends_at,
      graceEndsAt: current.grace_ends_at
    },
    features: (snapshots ?? []).map(row => ({
      key: row.feature_key,
      value: row.feature_value,
      classification: classifySubscriptionFeature(
        row.feature_key,
        classifications.get(row.feature_key)
      ),
      enforced: false,
      effectiveFrom: row.effective_from,
      effectiveUntil: row.effective_until
    })),
    usage: (usageRows ?? []).map(row => ({
      featureKey: row.feature_key,
      usedValue: Number(row.used_value),
      limitSnapshot: row.limit_snapshot === null ? null : Number(row.limit_snapshot),
      periodStart: row.period_start,
      periodEnd: row.period_end
    }))
  };
}
