import { createHash } from 'node:crypto';

const CLAIM_TOKEN = /^[A-Za-z0-9_-]{32,128}$/;

export function isValidGuestClaimToken(value: unknown): value is string {
  return typeof value === 'string' && CLAIM_TOKEN.test(value);
}

export function hashGuestClaimToken(token: string): string {
  if (!isValidGuestClaimToken(token)) throw new Error('guest_claim_invalid');
  return createHash('sha256').update(token).digest('hex');
}
