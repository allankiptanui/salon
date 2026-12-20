import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220123803_public_marketplace_reputation_read_empty_search_path_v1.sql',
  'utf8'
);

describe('public reputation SECURITY DEFINER search paths', () => {
  it('sets an empty search path on both public reputation read functions', () => {
    expect(migration).toContain("ALTER FUNCTION private.get_independent_professional_reputation(uuid) SET search_path TO ''");
    expect(migration).toContain("ALTER FUNCTION private.get_independent_professional_reputations(uuid[]) SET search_path TO ''");
  });

  it('does not alter the intentionally public read grants or function bodies', () => {
    expect(migration).not.toContain('REVOKE');
    expect(migration).not.toContain('DROP FUNCTION');
    expect(migration).not.toContain('CREATE OR REPLACE FUNCTION');
  });
});
