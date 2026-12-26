'use server';

import { revalidatePath } from 'next/cache';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;


export async function createSubscriptionPlanAction(formData: FormData) {
  await requirePlatformOwner();
  const tierCode = String(formData.get('tierCode') ?? '');
  const planCode = String(formData.get('planCode') ?? '').trim();
  const planName = String(formData.get('planName') ?? '').trim();
  const audience = String(formData.get('audience') ?? '');
  const description = String(formData.get('description') ?? '').trim();
  const sortOrder = Number(String(formData.get('sortOrder') ?? '100'));
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !['free', 'bronze', 'silver', 'gold'].includes(tierCode) ||
    !/^[a-z][a-z0-9_]{1,49}$/.test(planCode) ||
    planName.length < 1 || planName.length > 120 ||
    !['salon', 'independent', 'both'].includes(audience) ||
    (tierCode === 'free' && audience === 'both') ||
    description.length > 1000 ||
    !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000 ||
    reason.length < 12 || reason.length > 1000
  ) {
    throw new Error('Invalid subscription plan definition.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_create_subscription_plan', {
    p_tier_code: tierCode,
    p_plan_code: planCode,
    p_plan_name: planName,
    p_audience: audience,
    p_description: description || null,
    p_sort_order: sortOrder,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to create subscription plan.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function updateSubscriptionPlanAction(formData: FormData) {
  await requirePlatformOwner();
  const planId = String(formData.get('planId') ?? '');
  const planName = String(formData.get('planName') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim();
  const sortOrder = Number(String(formData.get('sortOrder') ?? '100'));
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(planId) || planName.length < 1 || planName.length > 120 ||
    description.length > 1000 ||
    !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000 ||
    reason.length < 12 || reason.length > 1000
  ) {
    throw new Error('Invalid subscription plan update.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_update_subscription_plan', {
    p_plan_id: planId,
    p_plan_name: planName,
    p_description: description || null,
    p_sort_order: sortOrder,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to update subscription plan.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function createSubscriptionFeatureAction(formData: FormData) {
  await requirePlatformOwner();
  const featureKey = String(formData.get('featureKey') ?? '').trim();
  const featureName = String(formData.get('featureName') ?? '').trim();
  const valueType = String(formData.get('valueType') ?? '');
  const description = String(formData.get('description') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !/^[a-z][a-z0-9_.]{1,99}$/.test(featureKey) ||
    featureName.length < 1 || featureName.length > 120 ||
    !['boolean', 'integer', 'number', 'text'].includes(valueType) ||
    description.length > 1000 || reason.length < 12 || reason.length > 1000
  ) {
    throw new Error('Invalid subscription feature definition.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_create_subscription_feature', {
    p_feature_key: featureKey,
    p_feature_name: featureName,
    p_value_type: valueType,
    p_description: description || null,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to create subscription feature.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function updateSubscriptionFeatureAction(formData: FormData) {
  await requirePlatformOwner();
  const featureId = String(formData.get('featureId') ?? '');
  const featureName = String(formData.get('featureName') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(featureId) || featureName.length < 1 || featureName.length > 120 ||
    description.length > 1000 || reason.length < 12 || reason.length > 1000
  ) {
    throw new Error('Invalid subscription feature update.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_update_subscription_feature', {
    p_feature_id: featureId,
    p_feature_name: featureName,
    p_description: description || null,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to update subscription feature.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function setSubscriptionPlanFeatureAction(formData: FormData) {
  await requirePlatformOwner();
  const versionId = String(formData.get('versionId') ?? '');
  const featureId = String(formData.get('featureId') ?? '');
  const featureValueRaw = String(formData.get('featureValueJson') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();

  if (!UUID.test(versionId) || !UUID.test(featureId) || !featureValueRaw ||
      reason.length < 12 || reason.length > 1000) {
    throw new Error('Invalid subscription entitlement request.');
  }

  let featureValue: boolean | number | string;
  try {
    featureValue = JSON.parse(featureValueRaw);
  } catch {
    throw new Error('Enter the feature value as valid JSON (for example true, 10, or "text").');
  }
  if (featureValue === null || Array.isArray(featureValue) ||
      (typeof featureValue === 'object')) {
    throw new Error('Entitlement values must be a JSON boolean, number or string.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_set_subscription_plan_version_feature', {
    p_plan_version_id: versionId,
    p_feature_id: featureId,
    p_feature_value: featureValue,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to save subscription entitlement.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function setSubscriptionPlanActiveAction(formData: FormData) {
  await requirePlatformOwner();
  const planId = String(formData.get('planId') ?? '');
  const activeValue = String(formData.get('active') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!UUID.test(planId) || !['true', 'false'].includes(activeValue) || reason.length < 12 || reason.length > 1000) {
    throw new Error('Invalid plan activation request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_set_subscription_plan_active', {
    p_plan_id: planId,
    p_active: activeValue === 'true',
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to update plan activation.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function createSubscriptionPlanVersionAction(formData: FormData) {
  await requirePlatformOwner();

  const planId = String(formData.get('planId') ?? '');
  const billingInterval = String(formData.get('billingInterval') ?? '');
  const amountKes = String(formData.get('amountKes') ?? '').trim();
  const trialDays = Number(String(formData.get('trialDays') ?? '7'));
  const salesStartsRaw = String(formData.get('salesStartsAt') ?? '').trim();
  const salesEndsRaw = String(formData.get('salesEndsAt') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(planId) ||
    !['monthly', 'annual'].includes(billingInterval) ||
    !Number.isInteger(trialDays) || trialDays < 0 || trialDays > 90 ||
    reason.length < 12 ||
    reason.length > 1000
  ) {
    throw new Error('Invalid subscription price request.');
  }

  const amountMatch = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(amountKes);
  if (!amountMatch) {
    throw new Error('Enter a valid KES amount with no more than two decimal places.');
  }

  const amountMinorBigInt =
    BigInt(amountMatch[1]) * 100n + BigInt((amountMatch[2] ?? '').padEnd(2, '0') || '0');
  if (amountMinorBigInt > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('The KES amount is too large.');
  }

  const salesStartsAt = salesStartsRaw ? new Date(`${salesStartsRaw}:00+03:00`) : new Date();
  const salesEndsAt = salesEndsRaw ? new Date(`${salesEndsRaw}:00+03:00`) : null;
  if (Number.isNaN(salesStartsAt.getTime()) || (salesEndsAt && Number.isNaN(salesEndsAt.getTime())) ||
      (salesEndsAt && salesEndsAt.getTime() <= salesStartsAt.getTime())) {
    throw new Error('Enter a valid price sales window. The end must be after the start.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_create_subscription_plan_version', {
    p_plan_id: planId,
    p_billing_interval: billingInterval,
    p_currency_code: 'KES',
    p_amount_minor: Number(amountMinorBigInt),
    p_trial_days: trialDays,
    p_sales_starts_at: salesStartsAt.toISOString(),
    p_sales_ends_at: salesEndsAt?.toISOString() ?? null,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to create subscription price version.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function setSubscriptionPlanVersionSalesAction(formData: FormData) {
  await requirePlatformOwner();
  const versionId = String(formData.get('versionId') ?? '');
  const enabledValue = String(formData.get('salesEnabled') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!UUID.test(versionId) || !['true', 'false'].includes(enabledValue) || reason.length < 12 || reason.length > 1000) {
    throw new Error('Invalid price publication request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_set_subscription_plan_version_sales', {
    p_version_id: versionId,
    p_sales_enabled: enabledValue === 'true',
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to update price publication.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function removeSubscriptionPlanFeatureAction(formData: FormData) {
  await requirePlatformOwner();
  const versionId = String(formData.get('versionId') ?? '');
  const featureId = String(formData.get('featureId') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(versionId) || !UUID.test(featureId) ||
    reason.length < 12 || reason.length > 1000
  ) {
    throw new Error('Invalid subscription entitlement removal request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_remove_subscription_plan_version_feature', {
    p_plan_version_id: versionId,
    p_feature_id: featureId,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to remove subscription entitlement.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}

export async function setSubscriptionFeatureClassificationAction(formData: FormData) {
  await requirePlatformOwner();
  const featureId = String(formData.get('featureId') ?? '');
  const classification = String(formData.get('classification') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  const allowedClassifications = ['baseline', 'paid', 'metered', 'unclassified'];

  if (
    !UUID.test(featureId) ||
    !allowedClassifications.includes(classification) ||
    reason.length < 12 ||
    reason.length > 1000
  ) {
    throw new Error('Invalid feature classification request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_set_subscription_feature_classification', {
    p_feature_id: featureId,
    p_classification: classification,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to update feature classification.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}


export async function setSubscriptionFeatureActiveAction(formData: FormData) {
  await requirePlatformOwner();
  const featureId = String(formData.get('featureId') ?? '');
  const activeValue = String(formData.get('active') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(featureId) ||
    !['true', 'false'].includes(activeValue) ||
    reason.length < 12 ||
    reason.length > 1000
  ) {
    throw new Error('Invalid feature activation request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_set_subscription_feature_active', {
    p_feature_id: featureId,
    p_active: activeValue === 'true',
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to update feature activation.');
  revalidatePath('/platform-owner');
  revalidatePath('/platform-owner/subscriptions');
}


export async function grantPlatformCapabilityAction(formData: FormData) {
  const { userId: actorId } = await requirePlatformOwner();
  const targetUserId = String(formData.get('userId') ?? '');
  const capability = String(formData.get('capability') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(targetUserId) ||
    targetUserId === actorId ||
    capability !== 'marketplace_moderator' ||
    reason.length < 12 ||
    reason.length > 1000
  ) {
    throw new Error('Invalid platform capability grant request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_grant_capability', {
    p_user_id: targetUserId,
    p_capability: capability,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to grant platform capability.');
  revalidatePath('/platform-owner/capabilities');
}

export async function revokePlatformCapabilityAction(formData: FormData) {
  await requirePlatformOwner();
  const targetUserId = String(formData.get('userId') ?? '');
  const capability = String(formData.get('capability') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(targetUserId) ||
    !['marketplace_moderator', 'catalogue_editor'].includes(capability) ||
    reason.length < 12 ||
    reason.length > 1000
  ) {
    throw new Error('Invalid platform capability revocation request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_revoke_capability', {
    p_user_id: targetUserId,
    p_capability: capability,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to revoke platform capability.');
  revalidatePath('/platform-owner/capabilities');
}


export async function saveSubscriptionRolloutDraftAction(formData: FormData) {
  await requirePlatformOwner();

  const stage = String(formData.get('proposedStage') ?? '');
  const pilotRaw = String(formData.get('pilotPercentage') ?? '');
  const monitoringRaw = String(formData.get('monitoringWindowMinutes') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  const providerAccountIds = formData.getAll('providerAccountIds').map(value => String(value));
  const allowedStages = ['compatibility', 'pilot', 'monitoring'];
  const pilotPercentage = Number(pilotRaw);
  const monitoringWindowMinutes = Number(monitoringRaw);

  if (
    !allowedStages.includes(stage) ||
    !Number.isInteger(pilotPercentage) ||
    !Number.isInteger(monitoringWindowMinutes) ||
    monitoringWindowMinutes < 60 ||
    monitoringWindowMinutes > 10080 ||
    reason.length < 12 ||
    reason.length > 1000 ||
    providerAccountIds.length > 100 ||
    providerAccountIds.some(id => !UUID.test(id)) ||
    new Set(providerAccountIds).size !== providerAccountIds.length
  ) {
    throw new Error('Invalid rollout draft. Check the stage, percentage, monitoring window, provider cohort and rationale.');
  }

  if (stage === 'compatibility') {
    if (pilotPercentage !== 0 || providerAccountIds.length !== 0) {
      throw new Error('Compatibility stage requires a 0% pilot and an empty provider cohort.');
    }
  } else if (pilotPercentage < 1 || pilotPercentage > 100 || providerAccountIds.length === 0) {
    throw new Error('Pilot and monitoring stages require a 1–100% pilot and at least one provider account.');
  }

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_save_subscription_rollout_draft', {
    p_proposed_stage: stage,
    p_pilot_percentage: pilotPercentage,
    p_monitoring_window_minutes: monitoringWindowMinutes,
    p_provider_account_ids: providerAccountIds,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to save the rollout draft.');
  revalidatePath('/platform-owner');
}
