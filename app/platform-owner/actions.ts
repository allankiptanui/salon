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
