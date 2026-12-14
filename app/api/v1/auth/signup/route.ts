import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';
import { signupSchema } from '@/lib/salon/signup';
import { isValidGuestClaimToken } from '@/lib/salon/guest-booking';
import { siteUrl } from '@/lib/site-url';

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_signup', 'Check your name, email and password confirmation.');

  const input = parsed.data;
  const email = input.email.toLowerCase();
  const emailHash = createHash('sha256').update(email).digest('hex');
  if (!(await rateLimit('customer-signup:email:' + emailHash, 5, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many account creation attempts. Try again later.');
  }

  const ip = request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? '';
  if (ip && !(await rateLimit('customer-signup:ip:' + createHash('sha256').update(ip).digest('hex'), 20, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many account creation attempts from this connection. Try again later.');
  }

  if (process.env.NODE_ENV === 'production' && !process.env.NEXT_PUBLIC_SITE_URL) {
    return fail(503, 'signup_unavailable', 'Email verification is not configured yet. Please contact the salon.');
  }

  const db = admin();
  const { data: salon, error: salonError } = await db.from('salons')
    .select('id').eq('slug', 'lilland-salon').eq('active', true).maybeSingle();
  if (salonError || !salon) {
    console.error('[signup] salon lookup failed:', salonError?.code ?? 'not_found');
    return fail(503, 'signup_unavailable', 'Account registration is temporarily unavailable. Please contact the salon.');
  }

  // Carry the claim token only inside the email verification redirect. The
  // server database stores its SHA-256 hash only; it is never exposed to client
  // JavaScript at booking time and the claim endpoint remains single-use.
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get('lilland_guest_claim')?.value;

  if (isValidGuestClaimToken(cookieToken)) {
    const { data: claimRows, error: claimLookupError } = await db.rpc('get_guest_booking_claim_for_signup', {
      p_token_hash: createHash('sha256').update(cookieToken).digest('hex')
    });
    const claim = Array.isArray(claimRows) ? claimRows[0] : null;
    if (claimLookupError) return fail(503, 'guest_booking_check_failed', 'We could not validate your saved booking. It remains saved; please retry.');
    if (!claim) return fail(410, 'guest_booking_expired', 'Your guest booking account-completion window has expired. Contact the salon for help.');
    if (String(claim.guest_email).toLowerCase() !== email) return fail(409, 'guest_booking_email_mismatch', 'Use the same email address you entered when booking: ' + claim.guest_email);
  }
  const redirectUrl = new URL('/auth/complete', siteUrl());
  redirectUrl.searchParams.set('next', '/app/customer/appointments');
  if (isValidGuestClaimToken(cookieToken)) redirectUrl.searchParams.set('claim', cookieToken);

  const { data: invited, error: inviteError } = await db.auth.admin.inviteUserByEmail(email, {
    data: {
      full_name: input.full_name,
      ...(input.phone ? { phone: input.phone } : {})
    },
    redirectTo: redirectUrl.toString()
  });

  if (inviteError || !invited.user) {
    console.error('[signup] invitation failed:', inviteError?.code ?? 'unknown');
    return fail(400, 'signup_unavailable', 'We could not start registration. If you already have an account, sign in instead.');
  }

  // Set the chosen password without marking the email as confirmed. The user
  // remains unverified until they complete the Supabase invitation link.
  const { error: passwordError } = await db.auth.admin.updateUserById(invited.user.id, {
    password: input.password
  });
  if (passwordError) {
    // Do not delete the invitation or the guest appointment on a partial failure.
    console.error('[signup] password setup failed:', passwordError.code ?? 'unknown');
    return fail(503, 'password_setup_pending', 'Your account invitation was created, but password setup needs assistance. Your booking remains saved; please contact the salon.');
  }

  // The claim transaction creates the salon_customers link after verification.
  // Avoid an upsert here because it could inadvertently reactivate a disabled link.
  return ok({ created: true, emailVerificationRequired: true, guestClaimRequired: isValidGuestClaimToken(cookieToken) }, 201);
}
