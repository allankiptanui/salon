import { describe, expect, it } from 'vitest';
import { hashGuestClaimToken, isValidGuestClaimToken } from '@/lib/salon/guest-booking';

describe('guest booking claim tokens', () => {
  const token = 'a'.repeat(43);
  it('accepts only opaque URL-safe high entropy token shapes', () => {
    expect(isValidGuestClaimToken(token)).toBe(true);
    expect(isValidGuestClaimToken('short')).toBe(false);
    expect(isValidGuestClaimToken('a'.repeat(129))).toBe(false);
    expect(isValidGuestClaimToken('a'.repeat(42) + '/')).toBe(false);
    expect(isValidGuestClaimToken(null)).toBe(false);
  });
  it('hashes a claim token consistently without returning the original token', () => {
    const hash = hashGuestClaimToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
    expect(hashGuestClaimToken(token)).toBe(hash);
  });
  it('refuses to hash malformed tokens', () => {
    expect(() => hashGuestClaimToken('not-a-token')).toThrow('guest_claim_invalid');
  });
});
