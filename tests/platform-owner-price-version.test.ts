import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');
const controls = readFileSync('app/platform-owner/owner-price-version-controls.tsx', 'utf8');
const page = readFileSync('app/platform-owner/subscriptions/page.tsx', 'utf8');
const migration = readFileSync(
  'supabase/migrations/20261224110000_subscription_owner_catalogue_authority_v1.sql',
  'utf8'
);

describe('platform owner subscription price creation', () => {
  it('places price creation behind the platform-owner MFA server action', () => {
    expect(actions).toContain('export async function createSubscriptionPlanVersionAction');
    expect(actions).toContain('await requirePlatformOwner();');
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_plan_version'");
    expect(actions).toContain("p_currency_code: 'KES'");
    expect(actions).toContain('p_trial_days: trialDays');
    expect(actions).toContain('p_reason: reason');
  });

  it('renders owner-controlled price and adjustable trial terms in the subscription console', () => {
    expect(page).toContain('<OwnerSubscriptionManagementControls');
    expect(controls).toContain('createSubscriptionPlanVersionAction');
    expect(controls).toContain('Subscription amount (KES)');
    expect(controls).toContain('name="trialDays"');
    expect(controls).toContain('defaultValue={defaultTrialDays}');
    expect(controls).toContain('max="90"');
    expect(controls).toContain('default seven days');
    expect(controls).toContain('defaultValue={defaultTrialDays}');
    expect(controls).toContain('Default: seven days.');
    expect(controls).toContain('min="0"');
    expect(controls).toContain('max="90"');
    expect(controls).toContain('No trial (Free plan)');
    expect(controls).toContain('name="salesStartsAt"');
    expect(controls).toContain('name="salesEndsAt"');
    expect(controls).toContain('value="monthly"');
    expect(controls).toContain('value="0"');
    expect(controls).toContain('Free fallback price versions have no sales end date');
    expect(controls).toContain('name="reason"');
  });

  it('enforces owner MFA and tier-aware trial rules in SQL', () => {
    expect(migration).toContain("auth.jwt() ->> 'aal'");
    expect(migration).toContain("'aal2'");
    expect(migration).toContain('public.is_platform_owner(v_actor)');
    expect(migration).toContain('revoke all on function public.admin_create_subscription_plan_version');
    expect(migration).toContain('p_trial_days');
    expect(migration).toContain('subscription_price_incompatible_with_plan_tier');
    expect(migration).toContain('p_amount_minor = 0');
    expect(migration).toContain('p_trial_days not between 0 and 90');
    expect(migration).toContain("p_currency_code <> 'KES'");
    expect(migration).toContain("p_billing_interval <> 'monthly'");
    expect(migration).toContain('p_sales_ends_at is not null');
  });
});
