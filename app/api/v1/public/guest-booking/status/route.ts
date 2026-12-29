import { cookies } from 'next/headers';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { hashGuestClaimToken, isValidGuestClaimToken } from '@/lib/salon/guest-booking';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get('lilland_guest_claim')?.value;
  if (!isValidGuestClaimToken(token)) {
    if (token) cookieStore.delete('lilland_guest_claim');
    const response = ok({ required: false });
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return response;
  }
  const { data, error } = await admin().rpc('get_guest_booking_claim_for_signup', {
    p_token_hash: hashGuestClaimToken(token)
  });
  if (error) return fail(503, 'guest_booking_check_failed', 'We could not check your saved booking. Refresh and try again.');
  const claim = Array.isArray(data) ? data[0] : null;
  if (!claim) {
    cookieStore.delete('lilland_guest_claim');
    const response = ok({ required: false, expired: true });
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return response;
  }
  const response = ok({ required: true, email: claim.guest_email, expiresAt: claim.expires_at });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
