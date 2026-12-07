import { describe, expect, it } from 'vitest';
import { validateAuth } from '../lib/salon/auth';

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
