import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';
import { signupSchema } from '@/lib/salon/signup';
import { getPublicSalonId, isPublicSalonSlug } from '@/lib/salon/public-booking';
import { isValidGuestClaimToken } from '@/lib/salon/guest-booking';
import { sendGuestAccountInvitation } from '@/lib/salon/guest-account-email';
import { siteUrl } from '@/lib/site-url';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

const guestSignupSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(24).optional().default(''),
  email: z.string().trim().email().max(254),
  salonSlug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/).optional()
});

export async function POST(request: Request) {
  const raw = await request.text().catch(() => '');
  if (raw.length > 8_192) return fail(413, 'request_too_large', 'The signup request is too large.');
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail(400, 'invalid_signup', 'Check your name and email address.'); }

  const rawObject = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const salonSlug = rawObject.salonSlug;
  if (salonSlug !== undefined && !isPublicSalonSlug(salonSlug)) return fail(400, 'invalid_salon', 'Choose a valid salon.');

  const cookieToken = (await cookies()).get('lilland_guest_claim')?.value;
  const hasGuestCookie = cookieToken !== undefined;
  const hasGuestClaim = isValidGuestClaimToken(cookieToken);
  if (hasGuestCookie && !hasGuestClaim) return fail(400, 'guest_claim_invalid', 'Your saved booking could not be validated. Return to the booking page or contact the salon.');

  const ip = trustedClientIp(request.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Account registration is temporarily unavailable.');
  const db = admin();

  if (!hasGuestClaim) {
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_signup', 'Check your name, email and password confirmation.');
    const input = parsed.data;
    const email = input.email.toLowerCase();
    const emailHash = createHash('sha256').update(email).digest('hex');
    if (!(await rateLimit('customer-signup:email:' + emailHash, 5, 60 * 60_000))) return fail(429, 'rate_limited', 'Too many account creation attempts. Try again later.');
    if (!(await rateLimit('customer-signup:ip:' + createHash('sha256').update(ip).digest('hex'), 20, 60 * 60_000))) return fail(429, 'rate_limited', 'Too many account creation attempts from this connection. Try again later.');

    const salonId = await getPublicSalonId(typeof salonSlug === 'string' ? salonSlug : null);
    if (typeof salonSlug === 'string' && !salonId) return fail(404, 'salon_not_found', 'That salon is not accepting new customer registrations.');
    if (salonId) {
      const { data: salon, error: salonError } = await db.from('salons').select('id').eq('id', salonId).eq('active', true).maybeSingle();
      if (salonError || !salon) return fail(503, 'signup_unavailable', 'Account registration is temporarily unavailable.');
    }

    const { data: created, error: createError } = await db.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
      user_metadata: { full_name: input.full_name, ...(input.phone ? { phone: input.phone } : {}) }
    });
    if (createError || !created.user) {
      console.error('[signup] account creation failed:', createError?.code ?? 'unknown');
      return fail(400, 'signup_unavailable', 'We could not create this account. If you already registered, sign in or reset your password.');
    }
    if (salonId) {
      const { error: linkError } = await db.from('salon_customers').upsert({
        salon_id: salonId, customer_id: created.user.id, active: true
      }, { onConflict: 'salon_id,customer_id', ignoreDuplicates: true });
      if (linkError) {
        await db.auth.admin.deleteUser(created.user.id);
        console.error('[signup] salon customer link failed:', linkError.code ?? 'unknown');
        return fail(500, 'signup_unavailable', 'Your account could not be linked to the salon. Please try again or contact reception.');
      }
    }
    return ok({ created: true }, 201);
  }

  const parsed = guestSignupSchema.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid_signup', 'Check your name and email address.');
  const input = parsed.data;
  const email = input.email.toLowerCase();
  const emailHash = createHash('sha256').update(email).digest('hex');
  if (!(await rateLimit('customer-signup:email:' + emailHash, 5, 60 * 60_000))) return fail(429, 'rate_limited', 'Too many account creation attempts. Try again later.');
  if (!(await rateLimit('customer-signup:ip:' + createHash('sha256').update(ip).digest('hex'), 20, 60 * 60_000))) return fail(429, 'rate_limited', 'Too many account creation attempts from this connection. Try again later.');

  if (process.env.NODE_ENV === 'production' && !process.env.NEXT_PUBLIC_SITE_URL) return fail(503, 'signup_unavailable', 'Email verification is not configured yet. Please contact the salon.');
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return fail(503, 'email_not_configured', 'Account verification email is not configured. Your booking remains saved; please contact the salon.');

  const tokenHash = createHash('sha256').update(cookieToken!).digest('hex');
  const { data: claimRows, error: claimLookupError } = await db.rpc('get_guest_booking_claim_for_signup', { p_token_hash: tokenHash });
  const claim = Array.isArray(claimRows) ? claimRows[0] : null;
  if (claimLookupError) return fail(503, 'guest_booking_check_failed', 'We could not validate your saved booking. It remains saved; please retry.');
  if (!claim) return fail(410, 'guest_booking_expired', 'Your guest booking account-completion window has expired. Contact the salon for help.');
  if (String(claim.guest_email).toLowerCase() !== email) return fail(409, 'guest_booking_email_mismatch', 'Use the same email address you entered when booking.');

  const { data: appointment, error: appointmentError } = await db.from('appointments')
    .select('id,salon_id').eq('id', claim.appointment_id).is('customer_id', null).eq('status', 'pending').maybeSingle();
  if (appointmentError || !appointment) return fail(410, 'guest_booking_expired', 'Your guest booking is no longer available to claim. Contact the salon for help.');
  const { data: salon, error: salonError } = await db.from('salons')
    .select('id,slug').eq('id', appointment.salon_id).maybeSingle();
  if (salonError || !salon) return fail(410, 'guest_booking_expired', 'The salon is not currently accepting this booking. Contact the salon for help.');
  if (input.salonSlug && input.salonSlug !== salon.slug) return fail(409, 'guest_booking_salon_mismatch', 'This saved booking belongs to a different salon. Continue using its original booking link.');

  const { data: existingProfile, error: existingError } = await db.from('profiles')
    .select('id,role,email,suspended_at,deleted_at').ilike('email', email).maybeSingle();
  if (existingError) return fail(503, 'account_lookup_failed', 'We could not check whether an account already exists. Please retry.');
  if (existingProfile) {
    if (existingProfile.role !== 'customer' || existingProfile.suspended_at || existingProfile.deleted_at) return fail(409, 'account_exists', 'This email is associated with an account that cannot claim this booking. Contact support.');
    const { data: existingAuth, error: existingAuthError } = await db.auth.admin.getUserById(existingProfile.id);
    if (existingAuthError || !existingAuth.user) return fail(503, 'account_lookup_failed', 'We could not check your existing account. Please retry.');
    if (existingAuth.user.email_confirmed_at) return fail(409, 'account_already_verified', 'An account already exists for this email. Sign in to claim your saved booking.');
  }

  const redirectUrl = new URL('/auth/complete', siteUrl());
  redirectUrl.searchParams.set('next', '/complete-account?guestBooking=1');
  redirectUrl.searchParams.set('claim', cookieToken!);
  const linkOptions = existingProfile
    ? { type: 'magiclink' as const, email, options: { redirectTo: redirectUrl.toString() } }
    : { type: 'invite' as const, email, options: { data: { full_name: input.full_name, ...(input.phone ? { phone: input.phone } : {}) }, redirectTo: redirectUrl.toString() } };
  const { data: generated, error: generateError } = await db.auth.admin.generateLink(linkOptions);
  const actionLink = generated?.properties?.action_link;
  if (generateError || !actionLink) {
    console.error('[signup] verification link generation failed:', generateError?.message ?? 'missing_link');
    return fail(503, 'verification_link_unavailable', 'We could not create a verification link. Your booking remains saved; please retry.');
  }
  const delivery = await sendGuestAccountInvitation(email, actionLink);
  if (!delivery.configured || !delivery.delivered) return fail(503, 'verification_delivery_failed', 'We could not deliver your verification email. Your booking remains saved; retry account setup to send another link.');
  const response = ok({ created: !existingProfile, existingUnverifiedAccount: !!existingProfile, emailVerificationRequired: true, guestClaimRequired: true }, existingProfile ? 200 : 201);
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
