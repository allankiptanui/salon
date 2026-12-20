import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const guard = readFileSync(
  'supabase/migrations/20261220122729_approved_portfolio_content_immutable_v1.sql',
  'utf8'
);
const grant = readFileSync(
  'supabase/migrations/20261220122742_approved_portfolio_content_guard_service_role_execution_v1.sql',
  'utf8'
);
const publicPortfolioRoute = readFileSync('app/api/marketplace/portfolio/[id]/route.ts', 'utf8');

describe('approved portfolio moderation content integrity', () => {
  it('prevents approved content and media references from changing without admin authority', () => {
    expect(guard).toContain("OLD.moderation_status = 'approved'");
    for (const field of ['title', 'description', 'media_path', 'media_kind']) {
      expect(guard).toContain(`NEW.${field} IS DISTINCT FROM OLD.${field}`);
    }
    expect(guard).toContain('private.is_platform_admin()');
    expect(guard).toContain('approved_portfolio_content_immutable_create_new_item_for_review');
  });

  it('preserves trusted service-role/admin moderation operations and uses an invoker empty-search-path trigger', () => {
    expect(guard).toContain('SECURITY INVOKER');
    expect(guard).toContain("SET search_path TO ''");
    expect(guard).toContain("current_user NOT IN ('service_role', 'postgres', 'supabase_admin')");
    expect(guard).toContain('professional_portfolio_approved_content_immutable');
    expect(grant).toContain('TO service_role');
  });

  it('keeps public media delivery gated by approval, consent, profile discovery and active provider', () => {
    expect(publicPortfolioRoute).toContain("item.visibility !== 'public'");
    expect(publicPortfolioRoute).toContain("item.moderation_status !== 'approved'");
    expect(publicPortfolioRoute).toContain('!item.consent_confirmed');
    expect(publicPortfolioRoute).toContain('!profile.discoverable');
    expect(publicPortfolioRoute).toContain("account.status !== 'active'");
  });
});
