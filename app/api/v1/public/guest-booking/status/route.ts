import { cookies } from 'next/headers';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { hashGuestClaimToken, isValidGuestClaimToken } from '@/lib/salon/guest-booking';

export const dynamic = 'force-dynamic';

export async function GET() {
  const token = (await cookies()).get('lilland_guest_claim')?.value;
  if (!isValidGuestClaimToken(token)) return ok({ required: false });
  const { data, error } = await admin().rpc('get_guest_booking_claim_for_signup', {
    p_token_hash: hashGuestClaimToken(token)
  });
  if (error) return dbFail(error);
  const claim = Array.isArray(data) ? data[0] : null;
  if (!claim) {
    const response = ok({ required: false, expired: true });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
  const response = ok({ required: true, email: claim.guest_email, expiresAt: claim.expires_at });
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
