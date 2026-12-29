import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const route = readFileSync('app/api/platform-owner/mfa/recover/route.ts', 'utf8');

describe('platform-owner pending MFA recovery endpoint', () => {
  it('derives identity from verified request claims and pins recovery to the owner Auth principal', () => {
    expect(route).toContain("sessionClient.auth.getClaims()");
    expect(route).toContain("userId !== PLATFORM_OWNER_AUTH_USER_ID");
    expect(route).toContain("claims?.aal !== 'aal1'");
    expect(route).toContain("service.rpc('is_platform_owner'");
  });

  it('lists factors administratively and deletes only one exact unverified owner TOTP factor', () => {
    expect(route).toContain('service.auth.admin.mfa.listFactors({ userId })');
    expect(route).toContain("factor.status === 'verified'");
    expect(route).toContain("factor.status === 'unverified'");
    expect(route).toContain("factor.friendly_name === OWNER_TOTP_FRIENDLY_NAME");
    expect(route).toContain('pending.length > 1');
    expect(route).toContain('service.auth.admin.mfa.deleteFactor({');
    expect(route).toContain('id: pending[0].id');
  });

  it('does not accept caller-supplied user or factor identifiers', () => {
    expect(route).not.toContain('await request.json()');
    expect(route).not.toContain('parsed.data.userId');
    expect(route).not.toContain('parsed.data.factorId');
    expect(route).toContain("request.headers.get('origin')");
  });
});
