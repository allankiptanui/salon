import { z } from 'zod';

export const signupSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(24).optional().default(''),
  email: z.string().trim().email().max(254)
});
