import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220124244_marketplace_public_profile_private_helper_acl_v1.sql',
  'utf8'
);

describe('marketplace public profile private helper ACL', () => {
  it('revokes inherited and explicit execution from every API role', () => {
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM PUBLIC'
    );
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM anon'
    );
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM authenticated'
    );
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM service_role'
    );
  });

  it('does not alter the public wrapper or its intentional public execute grant', () => {
    expect(migration).not.toContain('public.get_independent_professional_public_profile');
    expect(migration).not.toContain('GRANT EXECUTE');
  });
});
