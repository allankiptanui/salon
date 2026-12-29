import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261229160000_guest_booking_claim_signup_lookup_v1.sql', 'utf8');
const acceptance = readFileSync('supabase/tests/guest_booking_claim_lookup_acceptance.sql', 'utf8');
const signup = readFileSync('app/api/v1/auth/signup/route.ts', 'utf8');
const claim = readFileSync('app/api/v1/public/guest-booking/claim/route.ts', 'utf8');

describe('guest booking account-completion lookup', () => {
  it('stores and compares only SHA-256 digests and returns only a live pending guest booking', () => {
    expect(migration).toContain("p_token_hash !~ '^[0-9a-f]{64}$'");
    expect(migration).toContain("c.token_hash = decode(p_token_hash, 'hex')");
    expect(migration).toContain('c.claimed_at is null');
    expect(migration).toContain('a.customer_id is null');
    expect(migration).toContain("a.status = 'pending'");
    expect(migration).toContain('c.expires_at > now()');
    expect(migration).toContain('a.payment_hold_expires_at > now()');
    expect(migration).not.toContain('p_raw_token');
  });

  it('restricts lookup execution to the trusted server role', () => {
    expect(migration).toContain('from public, anon, authenticated');
    expect(migration).toContain('to service_role');
    expect(acceptance).toContain("has_function_privilege('anon'");
    expect(acceptance).toContain("has_function_privilege('authenticated'");
    expect(acceptance).toContain("has_function_privilege('service_role'");
  });

  it('uses the server-only lookup and request-bound authenticated claim flow', () => {
    expect(signup).toContain("rpc('get_guest_booking_claim_for_signup'");
    expect(claim).toContain('supabase.auth.getClaims()');
    expect(claim).toContain("rpc('claim_guest_booking_for_customer'");
    expect(claim).toContain('authUser.user?.email_confirmed_at');
  });
});
