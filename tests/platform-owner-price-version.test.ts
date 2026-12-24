import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');
const controls = readFileSync('app/platform-owner/owner-price-version-controls.tsx', 'utf8');
const page = readFileSync('app/platform-owner/page.tsx', 'utf8');
const migration = readFileSync(
  'supabase/migrations/20261224101500_subscription_price_owner_authority_v1.sql',
  'utf8'
);

describe('platform owner subscription price creation', () => {
  it('places price creation behind the platform-owner MFA server action', () => {
    expect(actions).toContain('export async function createSubscriptionPlanVersionAction');
    expect(actions).toContain('await requirePlatformOwner();');
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_plan_version'");
    expect(actions).toContain("p_currency_code: 'KES'");
    expect(actions).toContain('p_reason: reason');
  });

  it('renders price entry only in the owner control centre and fixes trial to seven days', () => {
    expect(page).toContain('<OwnerPriceVersionControls');
    expect(controls).toContain('createSubscriptionPlanVersionAction');
    expect(controls).toContain('Subscription amount (KES)');
    expect(controls).toContain('Trial: 7 days');
    expect(controls).not.toContain('name="trialDays"');
  });

  it('enforces owner MFA in SQL and closes the legacy editor price RPC', () => {
    expect(migration).toContain("auth.jwt() ->> 'aal'");
    expect(migration).toContain("'aal2'");
    expect(migration).toContain('public.is_platform_owner(v_actor)');
    expect(migration).toContain('revoke all on function public.admin_create_subscription_plan_version');
    expect(migration).toContain('subscription_plan_version_insert_requires_platform_owner_rpc');
    expect(migration).toContain('trial_days,');
    expect(migration).toContain('    7,');
  });
});
