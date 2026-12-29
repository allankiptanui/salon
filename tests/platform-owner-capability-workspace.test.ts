import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/platform-owner/capabilities/page.tsx', 'utf8');
const controls = readFileSync('app/platform-owner/capabilities/platform-capability-controls.tsx', 'utf8');
const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');

describe('Platform Owner capability governance workspace', () => {
  it('keeps capability reads behind the AAL2 Platform Owner gate', () => {
    expect(page).toContain('await requirePlatformOwner()');
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(page.indexOf("from('profiles')"));
    expect(page).toContain("userDb.rpc('platform_owner_list_capability_grants')");
  });

  it('exposes Marketplace moderator as the only new grant', () => {
    expect(controls).toContain("value: 'marketplace_moderator'");
    expect(actions).toContain("capability !== 'marketplace_moderator'");
    expect(controls).toContain('Legacy catalogue editor');
    expect(controls).toContain('Legacy grant');
  });

  it('keeps legacy grants visible and revocable without allowing new legacy grants', () => {
    expect(controls).toContain("grant.capability === 'catalogue_editor'");
    expect(controls).toContain('revokePlatformCapabilityAction');
    expect(actions).toContain("['marketplace_moderator', 'catalogue_editor'].includes(capability)");
    expect(actions).toContain("capability !== 'marketplace_moderator'");
  });

  it('requires a reason and keeps subscription policy separate', () => {
    expect(controls).toContain('minLength={12}');
    expect(controls).toContain('maxLength={1000}');
    expect(controls).toContain('Subscription feature classification and plan entitlements are managed separately');
    expect(controls).toContain('Salon roles, branch memberships, inventory permissions and booking permissions are not changed');
  });
});
