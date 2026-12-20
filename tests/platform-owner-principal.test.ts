import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  'supabase/migrations/20261220072311_20261220102200_platform_owner_principal_foundation_v1.sql',
  'utf8'
);
const hardening = readFileSync(
  'supabase/migrations/20261220072344_20261220103000_platform_owner_rpc_privilege_hardening_v1.sql',
  'utf8'
);
const serverOnly = readFileSync(
  'supabase/migrations/20261220072520_platform_owner_server_rpc_hardening_v1.sql',
  'utf8'
);
const gate = readFileSync('lib/platform-owner.ts', 'utf8');

describe('platform owner authority foundation', () => {
  it('defines one explicit Auth principal without inferring ownership from profile roles', () => {
    expect(migration).toContain('private.platform_owner_principal');
    expect(migration).toContain('singleton boolean primary key');
    expect(migration).toContain('references auth.users(id) on delete restrict');
    expect(serverOnly).toContain('profile_record.suspended_at is null');
    expect(serverOnly).toContain('profile_record.deleted_at is null');
    expect(serverOnly).not.toContain("profile_record.role = 'admin'");
    expect(migration).not.toContain('insert into private.platform_owner_principal');
  });

  it('keeps the principal table inaccessible to application and worker roles', () => {
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('revoke all on table private.platform_owner_principal from public, anon, authenticated, service_role');
    expect(hardening).toContain('revoke all on function public.is_platform_owner() from public, anon, service_role');
    expect(hardening).toContain('grant execute on function public.is_platform_owner() to authenticated');
    expect(serverOnly).toContain('revoke all on function public.is_platform_owner(uuid) from public, anon, authenticated');
    expect(serverOnly).toContain('grant execute on function public.is_platform_owner(uuid) to service_role');
  });

  it('requires a verified authenticated session, MFA assurance level 2 and the database owner predicate', () => {
    expect(gate).toContain("supabase.auth.getClaims()");
    expect(gate).toContain("data.claims.aal !== 'aal2'");
    expect(gate).toContain("admin().rpc('is_platform_owner'");
    expect(gate).toContain('p_user_id: userId');
    expect(gate).toContain("import { admin } from '@/lib/supabase/admin'");
    expect(gate).toContain("isOwner !== true");
    expect(gate).toContain("import { admin } from '@/lib/supabase/admin'");
  });
});
