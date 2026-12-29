import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { fail, ok } from '@/lib/api';
import { admin } from '@/lib/supabase/admin';
import { isValidGuestClaimToken } from '@/lib/salon/guest-booking';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const raw = await request.text().catch(() => '');
  if (raw.length > 2_048) return fail(413, 'request_too_large', 'The restore request is too large.');
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail(400, 'guest_claim_invalid', 'The booking verification link is invalid.'); }
  const token = body && typeof body === 'object' ? (body as { token?: unknown }).token : undefined;
  if (!isValidGuestClaimToken(token)) return fail(400, 'guest_claim_invalid', 'The booking verification link is invalid.');
  const { data, error } = await admin().rpc('get_guest_booking_claim_for_signup', {
    p_token_hash: createHash('sha256').update(token).digest('hex')
  });
  if (error) return fail(503, 'guest_booking_check_failed', 'We could not validate your booking. Please retry.');
  const claim = Array.isArray(data) ? data[0] : null;
  if (!claim) return fail(410, 'guest_booking_expired', 'The booking account-completion window has expired. Contact the salon for help.');
  const secondsRemaining = Math.floor((new Date(claim.expires_at).getTime() - Date.now()) / 1000);
  if (!Number.isFinite(secondsRemaining) || secondsRemaining <= 0) return fail(410, 'guest_booking_expired', 'The booking account-completion window has expired. Contact the salon for help.');
  const response = ok({ restored: true });
  (await cookies()).set('lilland_guest_claim', token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', path: '/', maxAge: Math.max(60, secondsRemaining)
  });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
