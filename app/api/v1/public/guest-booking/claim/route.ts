import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { hashGuestClaimToken, isValidGuestClaimToken } from '@/lib/salon/guest-booking';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const raw = await req.text().catch(() => '');
  if (raw.length > 2_048) return fail(413, 'request_too_large', 'The claim request is too large.');
  let body: unknown = {};
  if (raw) { try { body = JSON.parse(raw); } catch { return fail(400, 'invalid_request', 'The claim request is invalid.'); } }
  const cookieToken = (await cookies()).get('lilland_guest_claim')?.value;
  const bodyToken = body && typeof body === 'object' ? (body as { token?: unknown }).token : undefined;
  const token = isValidGuestClaimToken(bodyToken) ? bodyToken : cookieToken;
  if (!isValidGuestClaimToken(token)) return fail(404, 'guest_claim_not_found', 'There is no active guest booking to claim. Return to the booking confirmation or contact the salon.');

  const supabase = await createClient();
  const { data: authData, error: claimsError } = await supabase.auth.getClaims();
  const actor = authData?.claims?.sub as string | undefined;
  if (claimsError || !actor) return fail(401, 'unauthorized', 'Sign in or verify your email to claim this booking.');
  if (!(await rateLimit(actor + ':guest-booking-claim', 10, 60_000))) return fail(429, 'rate_limited', 'Too many claim attempts. Try again shortly.');

  const db = admin();
  const [{ data: profile, error: profileError }, { data: authUser, error: authError }] = await Promise.all([
    db.from('profiles').select('role,suspended_at,deleted_at').eq('id', actor).maybeSingle(),
    db.auth.admin.getUserById(actor)
  ]);
  if (profileError || authError) return dbFail(profileError ?? authError);
  if (!profile || profile.role !== 'customer' || profile.suspended_at || profile.deleted_at) return fail(403, 'customer_account_required', 'Use an active customer account to claim this booking.');
  if (!authUser.user?.email_confirmed_at) return fail(403, 'email_verification_required', 'Verify your email address before claiming the booking. The appointment remains saved.');

  const { data: appointmentId, error } = await db.rpc('claim_guest_booking_for_customer', {
    p_token_hash: hashGuestClaimToken(token),
    p_customer: actor
  });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('guest_claim_expired')) return fail(410, 'guest_claim_expired', 'This booking claim or payment hold has expired. Contact the salon for help.');
    if (message.includes('guest_claim_email_mismatch')) return fail(403, 'guest_claim_email_mismatch', 'Sign in with the verified email address used when booking.');
    if (message.includes('guest_claim_already_used')) return fail(409, 'guest_claim_already_used', 'This booking has already been claimed by an account.');
    if (message.includes('guest_claim_email_unverified')) return fail(403, 'email_verification_required', 'Verify the email address used for this booking before claiming it.');
    if (message.includes('customer_account_required')) return fail(403, 'customer_account_required', 'Use an active customer account to claim this booking.');
    if (message.includes('customer_salon_link_inactive')) return fail(403, 'customer_salon_link_inactive', 'This customer profile is inactive. Contact the salon to reactivate access.');
    return dbFail(error);
  }

  const response = ok({ appointmentId, claimed: true });
  response.cookies.delete('lilland_guest_claim');
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
