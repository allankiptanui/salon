import { describe, expect, it } from 'vitest';
import { validateAuth } from '../lib/salon/auth';
import { signupSchema } from '../lib/salon/signup';

describe('customer sign-up validation before email verification', () => {
  const valid = { full_name: 'Test Customer', phone: '0712345678', email: 'customer@example.com', password: '', confirm_password: '' };

  it('accepts valid customer details without a password before verification', () => {
    expect(validateAuth('signup', valid)).toEqual({});
  });

  it('rejects invalid email, incomplete name and malformed phone', () => {
    expect(validateAuth('signup', { ...valid, email: 'not-an-email' })).toHaveProperty('email');
    expect(validateAuth('signup', { ...valid, full_name: 'A' })).toHaveProperty('full_name');
    expect(validateAuth('signup', { ...valid, phone: 'abc' })).toHaveProperty('phone');
  });

  it('allows an omitted optional phone number', () => {
    expect(validateAuth('signup', { full_name: 'Test Customer', email: 'customer@example.com', password: '' })).toEqual({});
  });

  it('still requires a password for sign-in', () => {
    expect(validateAuth('login', { email: 'customer@example.com', password: '' })).toHaveProperty('password');
    expect(validateAuth('login', { email: 'customer@example.com', password: 'secret' })).toEqual({});
  });
});

describe('server-side sign-up schema', () => {
  const valid = { full_name: 'Test Customer', phone: '', email: 'customer@example.com' };

  it('accepts customer details without password fields because password setup follows verification', () => {
    expect(signupSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects invalid email and incomplete customer details', () => {
    expect(signupSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...valid, full_name: 'A' }).success).toBe(false);
  });

  it('trims name, phone and email and applies an empty phone default', () => {
    expect(signupSchema.parse({ full_name: '  Test Customer ', email: ' customer@example.com ' })).toEqual({
      full_name: 'Test Customer', phone: '', email: 'customer@example.com'
    });
  });
});

describe('safe post-authentication redirects', () => {
  it('rejects CRLF redirect injection', async () => {
    const { safeNext } = await import('../lib/salon/auth');
    expect(safeNext('/app\r\nLocation: https://evil.example')).toBe('/app');
  });

  it('rejects protocol-relative, absolute, backslash and encoded authority redirects', async () => {
    const { safeNext } = await import('../lib/salon/auth');
    for (const value of ['//evil.example', 'https://evil.example', '/\\evil.example', '/%2f%2fevil.example', '/%5cevil.example']) {
      expect(safeNext(value)).toBe('/app');
    }
  });

  it('rejects missing and malformed redirects', async () => {
    const { safeNext } = await import('../lib/salon/auth');
    expect(safeNext(undefined)).toBe('/app');
  });
});
