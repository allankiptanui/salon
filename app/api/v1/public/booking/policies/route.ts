import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getPublicSalonId, isPublicSalonSlug, publicSalonSlugFromRequest } from '@/lib/salon/public-booking';
import { rateLimit } from '@/lib/rate-limit';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const ip = trustedClientIp(req.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Online booking is temporarily unavailable.');
  if (!(await rateLimit('guest-policies:' + createHash('sha256').update(ip).digest('hex'), 60, 60_000))) {
    return fail(429, 'rate_limited', 'Too many policy requests. Please try again shortly.');
  }
  const slug = publicSalonSlugFromRequest(req);
  if (slug !== null && !isPublicSalonSlug(slug)) return fail(400, 'invalid_salon', 'Choose a valid salon.');
  const salonId = await getPublicSalonId(slug);
  if (!salonId) return fail(503, 'booking_unavailable', 'Online booking is temporarily unavailable.');
  const now = new Date().toISOString();
  const { data, error } = await admin().from('salon_policy_versions')
    .select('id,policy_key,version,title,content,effective_from,published_at')
    .eq('salon_id', salonId).eq('status', 'published')
    .lte('effective_from', now)
    .in('policy_key', ['booking', 'cancellations_refunds', 'marketing_consent'])
    .order('policy_key');
  if (error) return dbFail(error);
  const rows = data ?? [];
  const current = (key: string) => rows.find((row: any) => row.policy_key === key) ?? null;
  const required = [current('booking'), current('cancellations_refunds')].filter(Boolean);
  const missingRequired = ['booking', 'cancellations_refunds'].filter(key => !current(key));
  const response = ok({ required, marketing: current('marketing_consent'), missingRequired, ready: missingRequired.length === 0 });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
