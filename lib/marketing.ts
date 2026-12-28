import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createConfirmationToken(): string {
  return randomBytes(32).toString('base64url');
}

function tokenSecret(): string {
  const secret = process.env.MARKETING_TOKEN_SECRET;
  if (!secret || secret.length < 32) throw new Error('MARKETING_TOKEN_SECRET must be at least 32 characters.');
  return secret;
}

/** Stateless, permanent unsubscribe token. It remains valid even after the subscriber row changes. */
export function createUnsubscribeToken(subscriberId: string): string {
  const signature = createHmac('sha256', tokenSecret()).update(subscriberId).digest('base64url');
  return `${subscriberId}.${signature}`;
}

export function verifyUnsubscribeToken(token: string): string | null {
  const [id, signature, extra] = token.split('.');
  if (!id || !signature || extra || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const expected = createHmac('sha256', tokenSecret()).update(id).digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, 'base64url'); } catch { return null; }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? id : null;
}

export function appUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  if (!base) throw new Error('NEXT_PUBLIC_SITE_URL must be configured for email links.');
  return new URL(path, base.endsWith('/') ? base : `${base}/`).toString();
}
