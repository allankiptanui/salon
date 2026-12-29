import { describe, expect, it } from 'vitest';
import { isPlatformOwnerPath, safeNext, validateAuth } from '../lib/salon/auth';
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

describe('platform-owner sign-in destination detection', () => {\n  it('requires MFA for the owner route and its descendants', () => {\n    expect(isPlatformOwnerPath('/platform-owner')).toBe(true);\n    expect(isPlatformOwnerPath('/platform-owner/subscriptions')).toBe(true);\n  });\n\n  it('does not require owner MFA for ordinary Salon routes', () => {\n    expect(isPlatformOwnerPath('/app')).toBe(false);\n    expect(isPlatformOwnerPath('/admin')).toBe(false);\n    expect(isPlatformOwnerPath('/provider/setup')).toBe(false);\n  });\n});\n\ndescribe('safe redirect validation', () => {
  it('keeps a valid local professional continuation path and its query string', () => {
    expect(safeNext('/provider/setup?delivery=studio')).toBe('/provider/setup?delivery=studio');
  });

  it.each([
    '//evil.example',
    '/\\\\evil.example',
    'https://evil.example',
    '/%2f%2fevil.example',
    '/%5c%5cevil.example',
    '/%252f%252fevil.example',
    '/%255c%255cevil.example',
    '/%0d%0aLocation:%20https://evil.example',
    '/%E0%A4%A'
  ])('rejects unsafe redirect %s', (value) => {
    expect(safeNext(value)).toBe('/app');
  });

  it('uses the supplied fallback for an invalid continuation', () => {
    expect(safeNext('//evil.example', '/provider/setup?delivery=mobile')).toBe('/provider/setup?delivery=mobile');
  });
});
