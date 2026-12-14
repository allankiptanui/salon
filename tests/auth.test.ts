import { describe, expect, it } from 'vitest';
import { validateAuth } from '../lib/salon/auth';
import { signupSchema } from '../lib/salon/signup';

describe('customer sign-up validation', () => {
  const valid = { full_name: 'Test Customer', phone: '0712345678', email: 'customer@example.com', password: 'StrongPass123!', confirm_password: 'StrongPass123!' };

  it('accepts matching password and confirmation', () => {
    expect(validateAuth('signup', valid)).toEqual({});
  });

  it('rejects mismatched password confirmation', () => {
    expect(validateAuth('signup', { ...valid, confirm_password: 'DifferentPass123!' })).toEqual({ confirm_password: 'Passwords do not match.' });
  });

  it('requires a password of at least eight characters', () => {
    expect(validateAuth('signup', { ...valid, password: 'short', confirm_password: 'short' })).toHaveProperty('password');
  });

  it('does not require confirmation on sign-in', () => {
    expect(validateAuth('login', { email: 'customer@example.com', password: 'secret' })).toEqual({});
  });
});

describe('server-side sign-up schema', () => {
  const valid = { full_name: 'Test Customer', phone: '', email: 'customer@example.com', password: 'StrongPass123!', confirm_password: 'StrongPass123!' };

  it('accepts a valid email/password customer registration', () => {
    expect(signupSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects mismatched password confirmation on the server', () => {
    expect(signupSchema.safeParse({ ...valid, confirm_password: 'DifferentPass123!' }).success).toBe(false);
  });

  it('rejects invalid email and short passwords', () => {
    expect(signupSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...valid, password: 'short', confirm_password: 'short' }).success).toBe(false);
  });
});


describe('safe post-authentication redirects', () => {
  it('allows same-site application paths and preserves query/hash', async () => {
    const { safeNext } = await import('../lib/salon/auth');
    expect(safeNext('/app/customer?tab=history#latest')).toBe('/app/customer?tab=history#latest');
  });

  it('rejects protocol-relative, absolute, backslash and encoded authority redirects', async () => {
    const { safeNext } = await import('../lib/salon/auth');
    for (const value of ['//evil.example', 'https://evil.example', '/\\\\evil.example', '/%2f%2fevil.example', '/%5cevil.example']) {
      expect(safeNext(value)).toBe('/app');
    }
  });

  it('rejects control characters and malformed URLs', async () => {
    const { safeNext } = await import('../lib/salon/auth');
    expect(safeNext('/app\\r\\nLocation: https://evil.example')).toBe('/app');
    expect(safeNext(undefined)).toBe('/app');
  });
});
