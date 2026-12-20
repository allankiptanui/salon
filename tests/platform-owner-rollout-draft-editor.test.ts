import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/platform-owner/page.tsx', 'utf8');
const panel = readFileSync('app/platform-owner/owner-rollout-draft-panel.tsx', 'utf8');
const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');

describe('platform-owner staged rollout draft', () => {
  it('loads provider choices and cohort state only after the platform-owner page guard', () => {
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(
      page.indexOf("db.rpc('platform_owner_get_subscription_rollout_draft')")
    );
    expect(page).toContain("db.from('provider_accounts').select('id,provider_type,account_name,status')");
    expect(page).toContain('cohort_provider_account_ids: string[];');
    expect(page).toContain('selectedProviderIds={rolloutSnapshot?.cohort_provider_account_ids ?? []}');
    expect(page).toContain('OwnerRolloutDraftPanel');
  });

  it('exposes the draft editor fields and requires confirmation before saving', () => {
    expect(panel).toContain('name="proposedStage"');
    expect(panel).toContain('name="pilotPercentage"');
    expect(panel).toContain('name="monitoringWindowMinutes"');
    expect(panel).toContain('name="providerAccountIds"');
    expect(panel).toContain('name="reason"');
    expect(panel).toContain('window.confirm(');
    expect(panel).toContain('ENFORCEMENT OFF');
    expect(panel).toContain('Effective mode: compatibility');
  });

  it('authorizes and validates the save action before using the authenticated RPC client', () => {
    const action = actions.slice(actions.indexOf('export async function saveSubscriptionRolloutDraftAction'));
    expect(action.indexOf('await requirePlatformOwner()')).toBeLessThan(action.indexOf('await createClient()'));
    expect(action).toContain("db.rpc('platform_owner_save_subscription_rollout_draft'");
    expect(action).toContain('new Set(providerAccountIds).size');
    expect(action).toContain('reason.length < 12');
    expect(action).toContain('reason.length > 1000');
    expect(action).toContain("stage === 'compatibility'");
    expect(action).not.toContain('admin()');
  });

  it('keeps saving strictly separate from rollout activation and enforcement', () => {
    expect(panel).toContain('Saving records a proposal and audit rationale only');
    expect(panel).toContain('There is no activation');
    expect(actions).not.toContain('activateSubscriptionRollout');
    expect(actions).not.toContain('enableSubscriptionEnforcement');
  });
});
