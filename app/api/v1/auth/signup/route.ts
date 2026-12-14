import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';
import { signupSchema } from '@/lib/salon/signup';
import { isValidGuestClaimToken } from '@/lib/salon/guest-booking';
import { sendGuestAccountInvitation } from '@/lib/salon/guest-account-email';
import { siteUrl } from '@/lib/site-url';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_signup', 'Check your name and email address.');

  const input = parsed.data;
  const email = input.email.toLowerCase();
  const emailHash = createHash('sha256').update(email).digest('hex');
  if (!(await rateLimit('customer-signup:email:' + emailHash, 5, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many account creation attempts. Try again later.');
  }
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  if (ip && !(await rateLimit('customer-signup:ip:' + createHash('sha256').update(ip).digest('hex'), 20, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many account creation attempts from this connection. Try again later.');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.NEXT_PUBLIC_SITE_URL) {
    return fail(503, 'signup_unavailable', 'Email verification is not configured yet. Please contact the salon.');
  }
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return fail(503, 'email_not_configured', 'Account verification email is not configured. Your booking remains saved; please contact the salon.');
  }

  const db = admin();
  const { data: salon, error: salonError } = await db.from('salons')
    .select('id').eq('slug', 'lilland-salon').eq('active', true).maybeSingle();
  if (salonError || !salon) {
    console.error('[signup] salon lookup failed:', salonError?.code ?? 'not_found');
    return fail(503, 'signup_unavailable', 'Account registration is temporarily unavailable. Please contact the salon.');
  }

  const cookieToken = (await cookies()).get('lilland_guest_claim')?.value;
  const hasGuestClaim = isValidGuestClaimToken(cookieToken);
  if (hasGuestClaim) {
    const { data: claimRows, error: claimLookupError } = await db.rpc('get_guest_booking_claim_for_signup', {
      p_token_hash: createHash('sha256').update(cookieToken).digest('hex')
    });
    const claim = Array.isArray(claimRows) ? claimRows[0] : null;
    if (claimLookupError) return fail(503, 'guest_booking_check_failed', 'We could not validate your saved booking. It remains saved; please retry.');
    if (!claim) return fail(410, 'guest_booking_expired', 'Your guest booking account-completion window has expired. Contact the salon for help.');
    if (String(claim.guest_email).toLowerCase() !== email) return fail(409, 'guest_booking_email_mismatch', 'Use the same email address you entered when booking: ' + claim.guest_email);
  }

  // The profile trigger creates a customer profile for auth users. Reuse an
  // unverified partial account instead of attempting a duplicate invitation.
  const { data: existingProfile, error: existingError } = await db.from('profiles')
    .select('id,role,email').ilike('email', email).maybeSingle();
  if (existingError) return fail(503, 'account_lookup_failed', 'We could not check whether an account already exists. Please retry.');

  let linkType: 'invite' | 'magiclink' = 'invite';
  if (existingProfile) {
    if (existingProfile.role !== 'customer') return fail(409, 'account_exists', 'This email is already associated with an account. Sign in with the correct account email.');
    const { data: existingAuth, error: existingAuthError } = await db.auth.admin.getUserById(existingProfile.id);
    if (existingAuthError || !existingAuth.user) return fail(503, 'account_lookup_failed', 'We could not check your existing account. Please retry.');
    if (existingAuth.user.email_confirmed_at) return fail(409, 'account_already_verified', 'An account already exists for this email. Sign in or use Forgot password to recover access.');
    linkType = 'magiclink';
  }

  const redirectUrl = new URL('/auth/complete', siteUrl());
  redirectUrl.searchParams.set('next', '/app/customer/appointments');
  if (hasGuestClaim) redirectUrl.searchParams.set('claim', cookieToken!);

  const linkOptions = linkType === 'invite'
    ? { type: 'invite' as const, email, options: { data: { full_name: input.full_name, ...(input.phone ? { phone: input.phone } : {}) }, redirectTo: redirectUrl.toString() } }
    : { type: 'magiclink' as const, email, options: { redirectTo: redirectUrl.toString() } };
  const { data: generated, error: generateError } = await db.auth.admin.generateLink(linkOptions);
  const actionLink = generated?.properties?.action_link;
  if (generateError || !actionLink) {
    console.error('[signup] verification link generation failed:', generateError?.message ?? 'missing_link');
    return fail(503, 'verification_link_unavailable', 'We could not create a verification link. Your booking remains saved; please retry.');
  }

  const delivery = await sendGuestAccountInvitation(email, actionLink);
  if (!delivery.configured || !delivery.delivered) {
    return fail(503, 'verification_delivery_failed', 'We could not deliver your verification email. Your booking remains saved; retry account setup to send another link.');
  }
  return ok({ created: !existingProfile, existingUnverifiedAccount: !!existingProfile, emailVerificationRequired: true, guestClaimRequired: hasGuestClaim }, existingProfile ? 200 : 201);
}
