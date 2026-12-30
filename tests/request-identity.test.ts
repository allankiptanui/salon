import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { trustedClientIp } from '../lib/request-identity';

describe('trusted Vercel client identity', () => {
  it('prefers the Vercel-preserved client address', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': '203.0.113.10',
      'x-real-ip': '198.51.100.20',
      'x-forwarded-for': '192.0.2.30'
    });
    expect(trustedClientIp(headers)).toBe('203.0.113.10');
  });

  it('accepts a valid hosting-ingress fallback when the preferred header is absent', () => {
    expect(trustedClientIp(new Headers({ 'x-real-ip': '198.51.100.20' }))).toBe('198.51.100.20');
  });

  it('uses the first forwarded address only when supplied by the trusted ingress', () => {
    expect(trustedClientIp(new Headers({ 'x-forwarded-for': '192.0.2.30, 10.0.0.1' }))).toBe('192.0.2.30');
  });

  it('rejects malformed and missing addresses', () => {
    expect(trustedClientIp(new Headers({ 'x-vercel-forwarded-for': 'not-an-ip' }))).toBeNull();
    expect(trustedClientIp(new Headers())).toBeNull();
  });
});
