import { describe, expect, it } from 'vitest';
import { professionalSignupSchema } from '../lib/salon/professional-signup';

const valid = {
  first_name: 'Amina',
  last_name: 'Njeri',
  phone: '0712 345 678',
  email: 'AMINA@example.com',
  password: 'StrongPass123!',
  confirm_password: 'StrongPass123!',
  accept_terms: true,
  accept_privacy: true,
  delivery_mode: 'studio' as const
};

describe('independent professional signup validation', () => {
  it('normalizes a Kenyan mobile number and email address', () => {
    const parsed = professionalSignupSchema.parse(valid);
    expect(parsed.phone).toBe('+254712345678');
    expect(parsed.email).toBe('amina@example.com');
  });

  it('accepts Kenyan numbers already written with the country code', () => {
    expect(professionalSignupSchema.parse({ ...valid, phone: '+254 712 345 678' }).phone).toBe('+254712345678');
  });

  it('requires both legal names, mobile number and both policy acknowledgements', () => {
    expect(professionalSignupSchema.safeParse({ ...valid, first_name: '' }).success).toBe(false);
    expect(professionalSignupSchema.safeParse({ ...valid, phone: '' }).success).toBe(false);
    expect(professionalSignupSchema.safeParse({ ...valid, accept_terms: false }).success).toBe(false);
    expect(professionalSignupSchema.safeParse({ ...valid, accept_privacy: false }).success).toBe(false);
  });

  it('rejects invalid email addresses', () => {
    expect(professionalSignupSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
    expect(professionalSignupSchema.safeParse({ ...valid, email: 'missing-domain@' }).success).toBe(false);
  });

  it('rejects weak passwords and mismatched confirmation', () => {
    expect(professionalSignupSchema.safeParse({ ...valid, password: 'short', confirm_password: 'short' }).success).toBe(false);
    expect(professionalSignupSchema.safeParse({ ...valid, confirm_password: 'OtherPass123!' }).success).toBe(false);
  });

  it('retains the selected delivery mode and rejects unknown values', () => {
    expect(professionalSignupSchema.parse(valid).delivery_mode).toBe('studio');
    expect(professionalSignupSchema.safeParse({ ...valid, delivery_mode: 'unknown' }).success).toBe(false);
  });

  it('rejects malformed phone numbers', () => {
    expect(professionalSignupSchema.safeParse({ ...valid, phone: '1234' }).success).toBe(false);
  });
});
