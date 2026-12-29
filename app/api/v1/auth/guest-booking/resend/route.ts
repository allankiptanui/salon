import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';
import { isValidGuestClaimToken } from '@/lib/salon/guest-booking';
import { sendGuestAccountInvitation } from '@/lib/salon/guest-account-email';
import { siteUrl } from '@/lib/site-url';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const raw = await request.text().catch(() => '');
  if (raw.length > 2_048) return fail(413, 'request_too_large', 'The resend request is too large.');
  let body: unknown = {};
  if (raw) { try { body = JSON.parse(raw); } catch { return fail(400, 'invalid_request', 'The resend request is invalid.'); } }
  const bodyToken = body && typeof body === 'object' ? (body as { token?: unknown }).token : undefined;
  const cookieToken = (await cookies()).get('lilland_guest_claim')?.value;
  const token = isValidGuestClaimToken(bodyToken) ? bodyToken : cookieToken;
  if (!isValidGuestClaimToken(token)) return fail(404, 'guest_claim_not_found', 'We could not find the saved booking. Return to the booking browser or contact the salon.');

  const ip = trustedClientIp(request.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Verification email delivery is temporarily unavailable.');
  const db = admin();
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data: rows, error: lookupError } = await db.rpc('get_guest_booking_claim_for_signup', { p_token_hash: tokenHash });
  const claim = Array.isArray(rows) ? rows[0] : null;
  if (lookupError) return fail(503, 'guest_booking_check_failed', 'We could not validate the saved booking. Please retry.');
  if (!claim) return fail(410, 'guest_booking_expired', 'The account-completion link has expired. Contact the salon to recover your booking.');

  const email = String(claim.guest_email).toLowerCase();
  if (!(await rateLimit('guest-invite-resend:ip:' + createHash('sha256').update(ip).digest('hex'), 5, 15 * 60_000))) {
    return fail(429, 'rate_limited', 'Please wait before requesting another verification email.');
  }
  if (!(await rateLimit('guest-invite-resend:email:' + createHash('sha256').update(email).digest('hex'), 3, 15 * 60_000))) {
    return fail(429, 'rate_limited', 'Please wait before requesting another verification email.');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.NEXT_PUBLIC_SITE_URL) return fail(503, 'verification_link_unavailable', 'Email verification is not configured yet. Please contact the salon.');
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return fail(503, 'email_not_configured', 'Verification email delivery is not configured. Your booking remains saved; contact the salon for help.');
  }

  const { data: profile, error: profileError } = await db.from('profiles')
    .select('id,role,email,suspended_at,deleted_at').eq('email', email).maybeSingle();
  if (profileError) return fail(503, 'account_lookup_failed', 'We could not check your account. Please retry.');
  if (!profile || profile.role !== 'customer' || profile.suspended_at || profile.deleted_at) {
    return fail(404, 'account_not_found', 'Start account creation again using the saved booking.');
  }
  const { data: authResult, error: authError } = await db.auth.admin.getUserById(profile.id);
  if (authError || !authResult.user) return fail(503, 'account_lookup_failed', 'We could not check your account. Please retry.');
  if (authResult.user.email_confirmed_at) return fail(409, 'email_already_verified', 'Your email is already verified. Sign in and use password recovery if needed.');

  const redirect = new URL('/auth/complete', siteUrl());
  redirect.searchParams.set('next', '/complete-account?guestBooking=1');
  redirect.searchParams.set('claim', token);
  const { data: generated, error: generateError } = await db.auth.admin.generateLink({
    type: 'magiclink', email,
    options: { redirectTo: redirect.toString() }
  });
  const actionLink = generated?.properties?.action_link;
  if (generateError || !actionLink) {
    console.error('[guest-invite-resend] link generation failed:', generateError?.message ?? 'missing_link');
    return fail(503, 'verification_link_unavailable', 'We could not generate a fresh verification link. Your booking remains saved; contact the salon for help.');
  }
  const delivery = await sendGuestAccountInvitation(email, actionLink);
  if (!delivery.configured || !delivery.delivered) return fail(503, 'verification_delivery_failed', 'We could not deliver the verification email. Your booking and account remain saved; please retry shortly.');
  const response = ok({ sent: true, emailMasked: email.replace(/^(.).+(@.*)$/, '$1•••$2') });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
