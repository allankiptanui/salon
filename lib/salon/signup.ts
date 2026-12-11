import { z } from 'zod';

export const signupSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(24).optional().default(''),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
  confirm_password: z.string().min(8).max(72)
}).superRefine((value, context) => {
  if (value.password !== value.confirm_password) {
    context.addIssue({ code: 'custom', path: ['confirm_password'], message: 'Passwords do not match.' });
  }
});
