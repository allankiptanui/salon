import { z } from 'zod';

export const PROFESSIONAL_TERMS_VERSION = '2026-12-19-draft-1';
export const PROFESSIONAL_PRIVACY_VERSION = '2026-12-19-draft-1';

function normalizePhone(value: string): string {
  const compact = value.trim().replace(/[\\s().-]/g, '');
  if (compact.startsWith('+')) return compact;
  if (compact.startsWith('0')) return `+254${compact.slice(1)}`;
  if (compact.startsWith('254')) return `+${compact}`;
  return `+${compact}`;
}

export const professionalSignupSchema = z.object({
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().min(1).max(60),
  phone: z.string().trim().min(9).max(24).transform(normalizePhone)
    .refine((value) => /^\\+[1-9]\\d{7,14}$/.test(value), 'Enter a valid mobile number with country code.'),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(72),
  confirm_password: z.string().min(8).max(72),
  accept_terms: z.literal(true),
  accept_privacy: z.literal(true),
  delivery_mode: z.enum(['studio','mobile']).nullable().optional()
}).superRefine((value, context) => {
  if (value.password !== value.confirm_password) {
    context.addIssue({ code: 'custom', path: ['confirm_password'], message: 'Passwords do not match.' });
  }
  if (value.first_name.trim().length + value.last_name.trim().length > 120) {
    context.addIssue({ code: 'custom', path: ['last_name'], message: 'Please use a shorter name.' });
  }
});

export type ProfessionalSignupInput = z.infer<typeof professionalSignupSchema>;
