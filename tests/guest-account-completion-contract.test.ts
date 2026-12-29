import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261229160000_guest_booking_claim_signup_lookup_v1.sql', 'utf8');
const signup = readFileSync('app/api/v1/auth/signup/route.ts', 'utf8');
const claim = readFileSync('app/api/v1/public/guest-booking/claim/route.ts', 'utf8');
const restore = readFileSync('app/api/v1/public/guest-booking/restore/route.ts', 'utf8');
const status = readFileSync('app/api/v1/public/guest-booking/status/route.ts', 'utf8');
const resend = readFileSync('app/api/v1/auth/guest-booking/resend/route.ts', 'utf8');
const auth = readFileSync('components/auth-form.tsx', 'utf8');
const completion = readFileSync('components/auth-complete.tsx', 'utf8');
const password = readFileSync('components/complete-account-form.tsx', 'utf8');

describe('guest booking account completion', () => {
  it('looks up only an unclaimed, pending guest booking with unexpired claim and payment windows', () => {
    expect(migration).toContain("p_token_hash !~ '^[0-9a-f]{64}$'");
    expect(migration).toContain("c.token_hash = decode(p_token_hash, 'hex')");
    expect(migration).toContain('c.claimed_at is null');
    expect(migration).toContain('a.customer_id is null');
    expect(migration).toContain("a.status = 'pending'");
    expect(migration).toContain('c.expires_at > now()');
    expect(migration).toContain('a.payment_hold_expires_at > now()');
    expect(migration).toContain('from public, anon, authenticated');
    expect(migration).toContain('to service_role');
  });

  it('requires verified email and an active customer before atomically claiming', () => {
    expect(claim).toContain('supabase.auth.getClaims()');
    expect(claim).toContain('authUser.user?.email_confirmed_at');
    expect(claim).toContain("rpc('claim_guest_booking_for_customer'");
    expect(claim).toContain("profile.role !== 'customer'");
    expect(claim).toContain('profile.suspended_at || profile.deleted_at');
  });

  it('uses the cookie token for same-device signup and a signed verification link for cross-device recovery', () => {
    expect(signup).toContain("cookies()).get('lilland_guest_claim')");
    expect(signup).toContain("rpc('get_guest_booking_claim_for_signup'");
    expect(signup).toContain("type: 'invite'");
    expect(signup).toContain("type: 'magiclink'");
    expect(restore).toContain("cookies()).set('lilland_guest_claim'");
    expect(resend).toContain("rpc('get_guest_booking_claim_for_signup'");
    expect(resend).toContain("type: 'magiclink'");
    expect(completion).toContain("searchParams.get('claim')");
    expect(completion).toContain("JSON.stringify({ token: claimToken })");
  });

  it('does not expose password entry before guest email verification', () => {
    expect(auth).toContain("mode === 'signup' && !guestClaimRequired");
    expect(auth).toContain('const guestSignup = mode === \'signup\' && guestClaimRequired');
    expect(password).toContain('client.auth.updateUser({ password })');
    expect(password).toContain("fetch('/api/v1/public/guest-booking/claim'");
  });

  it('clears invalid or expired guest claim cookies and disables caching of status', () => {
    expect(status).toContain("cookieStore.delete('lilland_guest_claim')");
    expect(status).toContain("Cache-Control', 'private, no-store");
  });
});
