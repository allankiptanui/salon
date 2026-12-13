import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getPublicSalonId } from '@/lib/salon/public-booking';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const branch = params.get('branch') ?? '';
  const service = params.get('service') ?? '';
  const staff = params.get('staff') ?? '';
  const date = params.get('date') ?? '';
  if (![branch, service, staff].every((v) => /^[0-9a-f-]{36}$/i.test(v)) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) {
    return fail(400, 'invalid_slot_request', 'Choose a valid branch, service, stylist and date.');
  }
  const day = new Date(date + 'T00:00:00.000Z');
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return fail(400, 'invalid_slot_request', 'Choose a valid date.');
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!(await rateLimit('guest-slots:' + createHash('sha256').update(ip).digest('hex'), 120, 60_000))) return fail(429, 'rate_limited', 'Too many availability requests.');
  const salonId = await getPublicSalonId();
  if (!salonId) return fail(503, 'booking_unavailable', 'Online booking is temporarily unavailable.');
  const db = admin();
  const [{ data: branchRow, error: branchError }, { data: serviceRow, error: serviceError }] = await Promise.all([
    db.from('salon_branches').select('id').eq('id', branch).eq('salon_id', salonId).eq('active', true).maybeSingle(),
    db.from('salon_services').select('id').eq('id', service).eq('salon_id', salonId).eq('active', true).is('deleted_at', null).or('branch_id.is.null,branch_id.eq.' + branch).maybeSingle()
  ]);
  if (branchError || serviceError) return dbFail(branchError ?? serviceError);
  if (!branchRow || !serviceRow) return fail(404, 'service_unavailable', 'That branch or service is unavailable.');
  const { error: expiryError } = await db.rpc('expire_guest_booking_holds', { p_salon: salonId, p_branch: branch });
  if (expiryError) return dbFail(expiryError);
  const { data, error } = await db.rpc('get_slots_for_salon', {
    p_salon: salonId, p_branch: branch, p_service: service, p_staff: staff, p_date: date
  });
  if (error) return dbFail(error);
  return ok((data as { slot: string }[] | string[] | null ?? []).map((row) => typeof row === 'string' ? row : row.slot));
}
