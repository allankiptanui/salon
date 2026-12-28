import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const controls = readFileSync('app/platform-owner/capabilities/platform-capability-controls.tsx', 'utf8');
const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');
const capabilityTypes = readFileSync('lib/platform-capabilities.ts', 'utf8');
const migration = readFileSync('supabase/migrations/20261224110000_subscription_owner_catalogue_authority_v1.sql', 'utf8');

describe('retired subscription catalogue editor capability', () => {
  it('offers only Marketplace moderation as a grantable platform capability', () => {
    const grantOptions = controls.slice(
      controls.indexOf('const CAPABILITIES = ['),
      controls.indexOf('] as const;', controls.indexOf('const CAPABILITIES = ['))
    );
    expect(grantOptions).toContain('marketplace_moderator');
    expect(grantOptions).not.toContain('catalogue_editor');
    expect(capabilityTypes).toContain("export type PlatformCapability = 'marketplace_moderator'");
    expect(capabilityTypes).not.toContain("'catalogue_editor'");
  });

  it('rejects catalogue editor grants but still permits revoking historical grants', () => {
    const grantAction = actions.slice(
      actions.indexOf('export async function grantPlatformCapabilityAction'),
      actions.indexOf('export async function revokePlatformCapabilityAction')
    );
    const revokeAction = actions.slice(
      actions.indexOf('export async function revokePlatformCapabilityAction'),
      actions.indexOf('export async function saveSubscriptionRolloutDraftAction')
    );
    expect(grantAction).toContain("capability !== 'marketplace_moderator'");
    expect(grantAction).not.toContain("'catalogue_editor'");
    expect(revokeAction).toContain("['marketplace_moderator', 'catalogue_editor']");
  });

  it('fails closed for historical catalogue editor grants at the database layer', () => {
    const resolver = migration.slice(
      migration.indexOf('create or replace function private.has_platform_capability'),
      migration.indexOf('$function$;', migration.indexOf('create or replace function private.has_platform_capability')) + 11
    );
    const grant = migration.slice(
      migration.indexOf('create or replace function private.platform_owner_grant_capability'),
      migration.indexOf('$function$;', migration.indexOf('create or replace function private.platform_owner_grant_capability')) + 11
    );
    expect(resolver).toContain("p_capability is distinct from 'marketplace_moderator'");
    expect(resolver).not.toContain('catalogue_editor');
    expect(grant).toContain("p_capability is distinct from 'marketplace_moderator'");
    expect(grant).not.toContain('catalogue_editor');
  });
});
