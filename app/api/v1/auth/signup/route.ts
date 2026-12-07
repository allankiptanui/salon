import { createHash } from 'node:crypto';
import { z } from 'zod';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';

const signupSchema = z.object({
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

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_signup', 'Check your name, email and password confirmation.');

  const input = parsed.data;
  const email = input.email.toLowerCase();
  const forwardedIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const rateKey = createHash('sha256').update(`${email}:${forwardedIp}`).digest('hex');
  if (!(await rateLimit(`customer-signup:${rateKey}`, 5, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many account creation attempts. Try again later.');
  }

  const db = admin();
  const { data: salons, error: salonError } = await db.from('salons')
    .select('id').eq('active', true).limit(2);
  if (salonError || salons?.length !== 1) {
    console.error('[signup] active salon resolution failed:', salonError?.code ?? 'unexpected_active_salon_count');
    return fail(503, 'signup_unavailable', 'Account registration is temporarily unavailable. Please contact the salon.');
  }

  // Temporary approved mode: email/password only, with no confirmation email or SMS OTP.
  // Email ownership verification must be restored when the salon domain and sender are ready.
  const { data: created, error: createError } = await db.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      full_name: input.full_name,
      ...(input.phone ? { phone: input.phone } : {})
    }
  });

  if (createError || !created.user) {
    // Keep the response generic so account existence is not disclosed.
    console.error('[signup] account creation failed:', createError?.code ?? 'unknown');
    return fail(400, 'signup_unavailable', 'We could not create this account. If you already registered, sign in or reset your password.');
  }

  const { error: customerLinkError } = await db.from('salon_customers').upsert({
    salon_id: salons[0].id,
    customer_id: created.user.id,
    active: true
  }, { onConflict: 'salon_id,customer_id' });

  if (customerLinkError) {
    await db.auth.admin.deleteUser(created.user.id);
    console.error('[signup] salon customer link failed:', customerLinkError.code ?? 'unknown');
    return fail(500, 'signup_unavailable', 'Your account could not be linked to the salon. Please try again or contact reception.');
  }

  return ok({ created: true }, 201);
}
