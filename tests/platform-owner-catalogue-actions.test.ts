import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');
const controls = readFileSync('app/platform-owner/owner-catalog-controls.tsx', 'utf8');
const page = readFileSync('app/platform-owner/page.tsx', 'utf8');

describe('platform owner catalogue publication controls', () => {
  it('requires the platform-owner MFA gate before each privileged operation', () => {
    expect(actions.match(/await requirePlatformOwner\(\)/g)).toHaveLength(14);
    expect(actions).toContain("import { createClient } from '@/lib/supabase/server'");
    expect(actions).not.toContain("from '@/lib/supabase/admin'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_plan_active'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_plan_version_sales'");
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_plan_version'");
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_plan'");
    expect(actions).toContain("db.rpc('platform_owner_update_subscription_plan'");
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_feature'");
    expect(actions).toContain("db.rpc('platform_owner_update_subscription_feature'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_plan_version_feature'");
    expect(actions).toContain("db.rpc('platform_owner_remove_subscription_plan_version_feature'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_feature_classification'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_feature_active'");
    expect(actions).toContain("db.rpc('platform_owner_grant_capability'");
    expect(actions).toContain("db.rpc('platform_owner_revoke_capability'");
  });

  it('validates identifiers and boolean inputs at the server boundary', () => {
    expect(actions).toContain('UUID.test(planId)');
    expect(actions).toContain('UUID.test(versionId)');
    expect(actions).toContain('amountMinorBigInt > BigInt(Number.MAX_SAFE_INTEGER)');
    expect(actions).toContain('Number.isInteger(trialDays)');
    expect(actions).toContain("(tierCode === 'free' && audience === 'both')");
    expect(actions).toContain('p_trial_days: trialDays');
    expect(actions).toContain('p_reason: reason');
    expect(actions).toContain('salesStartsRaw');
    expect(actions).toContain('salesEndsRaw');
    expect(actions).toContain('reason.length < 12');
    expect(actions).toContain("['true', 'false'].includes(activeValue)");
    expect(actions).toContain("['true', 'false'].includes(enabledValue)");
    expect(actions).toContain("revalidatePath('/platform-owner')");
  });

  it('renders publication actions only inside the owner control centre', () => {
    expect(page).not.toContain('<OwnerCatalogControls');
    expect(page).not.toContain('<OwnerPriceVersionControls');
    expect(page).not.toContain('<OwnerFeaturePolicyControls');
    expect(page).toContain('href="/platform-owner/subscriptions"');
    expect(controls).toContain('setSubscriptionPlanActiveAction');
    expect(controls).toContain('setSubscriptionPlanVersionSalesAction');
    expect(controls).toContain('window.confirm');
    expect(controls).toContain('name="reason"');
  });
});
