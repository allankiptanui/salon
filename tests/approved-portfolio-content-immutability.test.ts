import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const guard = readFileSync(
  'supabase/migrations/20261220122729_approved_portfolio_content_immutable_v1.sql',
  'utf8'
);
const remediation = readFileSync(
  'supabase/migrations/20261223103000_marketplace_moderation_capability_v1.sql',
  'utf8'
);
const immutableGuard = remediation.slice(remediation.indexOf('create or replace function private.guard_approved_portfolio_content_immutable()'));
const publicPortfolioRoute = readFileSync('app/api/marketplace/portfolio/[id]/route.ts', 'utf8');

describe('approved portfolio moderation content integrity', () => {
  it('prevents approved content and media references from changing without an explicit audited maintenance path', () => {
    expect(guard).toContain("OLD.moderation_status = 'approved'");
    for (const field of ['title', 'description', 'media_path', 'media_kind']) {
      expect(guard).toContain(`NEW.${field} IS DISTINCT FROM OLD.${field}`);
    }
    expect(remediation).toContain("old.moderation_status = 'approved'");
    expect(remediation).not.toContain('private.is_platform_admin()');
    expect(guard).toContain('approved_portfolio_content_immutable_create_new_item_for_review');
  });

  it('does not give moderators or service-role writes a content immutability bypass', () => {
    expect(remediation).toContain('create or replace function private.guard_approved_portfolio_content_immutable()');
    expect(immutableGuard).toContain("current_user not in ('postgres', 'supabase_admin')");
    expect(immutableGuard).not.toContain("current_user not in ('service_role', 'postgres', 'supabase_admin')");
    expect(immutableGuard).not.toContain('private.has_platform_capability');
  });

  it('keeps public media delivery gated by approval, consent, profile discovery and active provider', () => {
    expect(publicPortfolioRoute).toContain("item.visibility !== 'public'");
    expect(publicPortfolioRoute).toContain("item.moderation_status !== 'approved'");
    expect(publicPortfolioRoute).toContain('!item.consent_confirmed');
    expect(publicPortfolioRoute).toContain('!profile.discoverable');
    expect(publicPortfolioRoute).toContain("account.status !== 'active'");
    expect(publicPortfolioRoute).toContain('ownerProfile.suspended_at');
    expect(publicPortfolioRoute).toContain('ownerProfile.deleted_at');
  });
});
