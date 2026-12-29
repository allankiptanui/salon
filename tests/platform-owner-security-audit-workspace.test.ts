import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/platform-owner/security-audit/page.tsx', 'utf8');
const explorer = readFileSync('components/platform-owner/platform-security-audit-explorer.tsx', 'utf8');
const migration = readFileSync('supabase/migrations/20261223101000_platform_security_audit_foundation_v1.sql', 'utf8');

describe('Platform Owner security audit workspace', () => {
  it('requires the Platform Owner gate before reading the audit RPC', () => {
    expect(page).toContain('await requirePlatformOwner()');
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(page.indexOf('db.rpc('));
    expect(page).toContain("db.rpc('platform_owner_list_security_audit_events', { p_limit: 100 })");
  });

  it('keeps audit reads AAL2-gated and bounded in the database', () => {
    expect(migration).toContain("auth.jwt() ->> 'aal'");
    expect(migration).toContain("'aal2'");
    expect(migration).toContain('public.is_platform_owner(v_actor)');
    expect(migration).toContain('least(coalesce(p_limit, 100), 200)');
  });

  it('provides searchable event metadata and filters only the loaded result', () => {
    expect(explorer).toContain('metadataText(event.metadata)');
    expect(explorer).toContain('Event type');
    expect(explorer).toContain('Newest first');
    expect(explorer).toContain('latest 100 records');
    expect(explorer).toContain('not an unbounded historical search');
  });

  it('provides accessible desktop and mobile metadata controls', () => {
    expect(explorer).toContain('<caption className="sr-only">');
    expect(explorer).toContain('aria-label="Security event explorer"');
    expect(explorer).toContain('aria-controls=');
    expect(explorer).toContain('md:hidden');
  });

  it('documents separation from tenant-scoped Salon audit logs and protects append-only history', () => {
    expect(migration).toContain('before update or delete on private.platform_security_audit_events');
    expect(migration).toContain('platform_security_audit_events_are_append_only');
    expect(page).toContain('separate from Salon branch audit records');
  });
});
