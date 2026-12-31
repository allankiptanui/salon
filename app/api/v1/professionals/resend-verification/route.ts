import { createHash } from 'node:crypto';
import { z } from 'zod';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { publicAuth } from '@/lib/supabase/auth-public';

const schema = z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), next: z.string().optional() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_request', 'Enter a valid email address.');

  const { email, next } = parsed.data;
  const emailKey = createHash('sha256').update(email).digest('hex');
  if (!(await rateLimit(`professional-verification:email:${emailKey}`, 3, 15 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many verification requests. Please wait before trying again.');
  }

  const clientIp = request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? '';
  if (clientIp) {
    const ipKey = createHash('sha256').update(clientIp).digest('hex');
    if (!(await rateLimit(`professional-verification:ip:${ipKey}`, 10, 60 * 60_000))) {
      return fail(429, 'rate_limited', 'Too many verification requests. Please try again later.');
    }
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;
  const safePath = next && next.startsWith('/') && !next.startsWith('//') ? next : '/provider/setup';
  const emailRedirectTo = `${origin}/auth/confirm-professional?next=${encodeURIComponent(safePath)}`;

  // Deliberately return the same success response whether the address exists,
  // is already confirmed, or has a pending signup.
  const { error } = await publicAuth().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo }
  });
  if (error) console.info('[professional-verification] resend not accepted');
  return ok({ accepted: true, message: 'If this address has a pending professional registration, a verification email will be sent.' });
}
