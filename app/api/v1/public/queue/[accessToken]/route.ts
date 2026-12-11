import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { nairobiToday } from '@/lib/salon/dates';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function GET(_req: Request, ctx: { params: Promise<{ accessToken: string }> }) {
  const { accessToken } = await ctx.params;
  if (!/^[a-f0-9]{64}$/i.test(accessToken)) return fail(404, 'queue_not_found', 'This queue link is invalid or has expired.');
  const tokenHash = sha256(accessToken);
  if (!(await rateLimit(`public-queue:${tokenHash}`, 30, 60_000))) {
    return fail(429, 'rate_limited', 'Please wait a moment before refreshing your queue status.');
  }
  const db = admin();
  const { data: entry, error } = await db.from('walk_in_queue_entries')
    .select('id,salon_id,branch_id,queue_date,queue_number,status,checked_in_at,access_expires_at,appointment_id,price_snapshot,currency,recipient_age,price_source,salon_branches!walk_in_queue_branch_salon_fk(name),salon_services!walk_in_queue_service_fk(name)')
    .eq('access_token_hash', tokenHash).maybeSingle();
  if (error) return dbFail(error);
  if (entry) {
    const { error: expiryError } = await db.rpc('expire_walkin_appointment_offers', { p_salon: (entry as any).salon_id, p_branch: entry.branch_id });
    if (expiryError) return dbFail(expiryError);
  }
  if (!entry || new Date(entry.access_expires_at).getTime() <= Date.now()) {
    return fail(404, 'queue_not_found', 'This queue link is invalid or has expired. Please ask reception for help.');
  }
  const staleQueueDay = entry.queue_date < nairobiToday() && ['waiting','called','offered'].includes(entry.status);
  const visibleStatus = staleQueueDay ? 'expired' : entry.status;
  let position = 0;
  if (visibleStatus === 'waiting') {
    const { count, error: countError } = await db.from('walk_in_queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('branch_id', entry.branch_id).eq('queue_date', entry.queue_date)
      .eq('status', 'waiting').lt('queue_number', entry.queue_number);
    if (countError) return dbFail(countError);
    position = (count ?? 0) + 1;
  }
  return ok({
    queueNumber: `W-${String(entry.queue_number).padStart(3, '0')}`,
    status: visibleStatus,
    position,
    branch: (entry.salon_branches as any)?.name ?? 'Salon branch',
    service: (entry.salon_services as any)?.name ?? 'Requested service',
    checkedInAt: entry.checked_in_at,
    price: entry.price_snapshot,
    currency: entry.currency,
    appointmentCreated: Boolean(entry.appointment_id)
  });
}
