import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/platform-owner/page.tsx', 'utf8');
const panel = readFileSync('app/platform-owner/owner-rollout-draft-panel.tsx', 'utf8');

describe('platform-owner staged rollout draft', () => {
  it('loads rollout state only after the platform-owner page guard', () => {
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(
      page.indexOf("db.rpc('platform_owner_get_subscription_rollout_draft')")
    );
    expect(page).toContain('OwnerRolloutDraftPanel');
  });

  it('presents a draft proposal with a save action but no activation control', () => {
    expect(panel).toContain('ENFORCEMENT OFF');
    expect(panel).toContain('Effective mode: compatibility');
    expect(panel).toContain('does not change provider access');
    expect(panel).toContain('There is no activation');
    expect(panel).toContain('action={saveSubscriptionRolloutDraftAction}');
    expect(panel).not.toContain('platform_owner_activate_subscription_rollout');
    expect(panel).not.toContain('onClick=');
  });

  it('does not imply that monitoring or rollback is already operational', () => {
    expect(panel).toContain('automatic traffic sampling');
    expect(panel).toContain('rollback action in this sequence');
  });
});
