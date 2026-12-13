import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getPublicSalonId } from '@/lib/salon/public-booking';

export const dynamic = 'force-dynamic';

export async function GET() {
  const salonId = await getPublicSalonId();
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
  return ok({ required, marketing: current('marketing_consent'), missingRequired, ready: missingRequired.length === 0 });
}
