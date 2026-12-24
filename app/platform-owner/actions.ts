'use server';

import { revalidatePath } from 'next/cache';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function setSubscriptionPlanActiveAction(formData: FormData) {
  await requirePlatformOwner();
  const planId = String(formData.get('planId') ?? '');
  const activeValue = String(formData.get('active') ?? '');
  if (!UUID.test(planId) || !['true', 'false'].includes(activeValue)) {
    throw new Error('Invalid plan activation request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('admin_set_subscription_plan_active', {
    p_plan_id: planId,
    p_active: activeValue === 'true'
  });
  if (error) throw new Error(error.message || 'Unable to update plan activation.');
  revalidatePath('/platform-owner');
}

export async function createSubscriptionPlanVersionAction(formData: FormData) {
  await requirePlatformOwner();

  const planId = String(formData.get('planId') ?? '');
  const billingInterval = String(formData.get('billingInterval') ?? '');
  const amountKes = String(formData.get('amountKes') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(planId) ||
    !['monthly', 'annual'].includes(billingInterval) ||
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

  const db = await createClient();
  const { error } = await db.rpc('platform_owner_create_subscription_plan_version', {
    p_plan_id: planId,
    p_billing_interval: billingInterval,
    p_currency_code: 'KES',
    p_amount_minor: Number(amountMinorBigInt),
    p_sales_starts_at: new Date().toISOString(),
    p_sales_ends_at: null,
    p_reason: reason
  });
  if (error) throw new Error(error.message || 'Unable to create subscription price version.');
  revalidatePath('/platform-owner');
}

export async function setSubscriptionPlanVersionSalesAction(formData: FormData) {
  await requirePlatformOwner();
  const versionId = String(formData.get('versionId') ?? '');
  const enabledValue = String(formData.get('salesEnabled') ?? '');
  if (!UUID.test(versionId) || !['true', 'false'].includes(enabledValue)) {
    throw new Error('Invalid price publication request.');
  }

  const db = await createClient();
  const { error } = await db.rpc('admin_set_subscription_plan_version_sales', {
    p_version_id: versionId,
    p_sales_enabled: enabledValue === 'true',
    p_sales_starts_at: null,
    p_sales_ends_at: null
  });
  if (error) throw new Error(error.message || 'Unable to update price publication.');
  revalidatePath('/platform-owner');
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
}


export async function grantPlatformCapabilityAction(formData: FormData) {
  const { userId: actorId } = await requirePlatformOwner();
  const targetUserId = String(formData.get('userId') ?? '');
  const capability = String(formData.get('capability') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !UUID.test(targetUserId) ||
    targetUserId === actorId ||
    !['marketplace_moderator', 'catalogue_editor'].includes(capability) ||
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
