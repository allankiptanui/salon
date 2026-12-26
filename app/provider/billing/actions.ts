'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function startProviderSubscriptionTrialAction(formData: FormData) {
  const providerAccountId = String(formData.get('providerAccountId') ?? '');
  const planVersionId = String(formData.get('planVersionId') ?? '');
  const idempotencyKey = String(formData.get('idempotencyKey') ?? '');
  const acceptTrialTerms = String(formData.get('acceptTrialTerms') ?? '');

  if (
    !UUID.test(providerAccountId) ||
    !UUID.test(planVersionId) ||
    !UUID.test(idempotencyKey) ||
    acceptTrialTerms !== 'on'
  ) {
    throw new Error('Invalid trial activation request. Refresh the billing page and try again.');
  }

  const db = await createClient();
  const {
    data: { user },
    error: authError
  } = await db.auth.getUser();

  if (authError || !user) {
    throw new Error('Sign in with an authorized provider billing account to start a trial.');
  }

  const { error } = await db.rpc('provider_start_subscription_trial', {
    p_provider_account_id: providerAccountId,
    p_plan_version_id: planVersionId,
    p_terms_accepted: true,
    p_idempotency_key: idempotencyKey
  });

  if (error) {
    const message = error.message || 'Unable to start the provider trial.';
    if (message.includes('provider_trial_already_consumed')) {
      throw new Error('This provider account has already used its one-time seven-day trial.');
    }
    if (message.includes('published_free_fallback_required_before_trial')) {
      throw new Error('A matching Free plan is not yet available. Trial activation is temporarily unavailable.');
    }
    if (message.includes('provider_subscription_already_current')) {
      throw new Error('This provider account already has a current subscription.');
    }
    if (message.includes('provider_billing_management_required')) {
      throw new Error('Only an active provider owner or administrator can manage this subscription.');
    }
    throw new Error(message);
  }

  revalidatePath('/provider/billing');
}
