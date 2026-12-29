import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getPublicSalonId, isPublicSalonSlug } from '@/lib/salon/public-booking';
import { rateLimit } from '@/lib/rate-limit';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const branch = params.get('branch') ?? '';
  const service = params.get('service') ?? '';
  const staff = params.get('staff') ?? '';
  const date = params.get('date') ?? '';
  const salonSlug = params.get('salon');
  if (salonSlug !== null && !isPublicSalonSlug(salonSlug)) return fail(400, 'invalid_salon', 'Choose a valid salon.');
  if (![branch, service, staff].every((v) => /^[0-9a-f-]{36}$/i.test(v)) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return fail(400, 'invalid_slot_request', 'Choose a valid branch, service, stylist and date.');
  }
  const day = new Date(date + 'T00:00:00.000Z');
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return fail(400, 'invalid_slot_request', 'Choose a valid date.');
  const ip = trustedClientIp(req.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Online booking is temporarily unavailable.');
  if (!(await rateLimit('guest-slots:' + createHash('sha256').update(ip).digest('hex'), 120, 60_000))) return fail(429, 'rate_limited', 'Too many availability requests.');
  const salonId = await getPublicSalonId(salonSlug);
  if (!salonId) return fail(503, 'booking_unavailable', 'Online booking is temporarily unavailable.');
  const db = admin();
  const [{ data: branchRow, error: branchError }, { data: serviceRow, error: serviceError }, { data: staffProfile, error: staffError }, { data: membership, error: membershipError }, { data: staffService, error: staffServiceError }] = await Promise.all([
    db.from('salon_branches').select('id').eq('id', branch).eq('salon_id', salonId).eq('active', true).maybeSingle(),
    db.from('salon_services').select('id').eq('id', service).eq('salon_id', salonId).eq('active', true).is('deleted_at', null).or('branch_id.is.null,branch_id.eq.' + branch).maybeSingle(),
    db.from('staff_profiles').select('user_id').eq('salon_id', salonId).eq('branch_id', branch).eq('user_id', staff).eq('active', true).maybeSingle(),
    db.from('salon_memberships').select('user_id').eq('salon_id', salonId).eq('user_id', staff).eq('role', 'staff').eq('active', true).maybeSingle(),
    db.from('staff_services').select('staff_id').eq('salon_id', salonId).eq('staff_id', staff).eq('service_id', service).maybeSingle()
  ]);
  if (branchError || serviceError || staffError || membershipError || staffServiceError) return dbFail(branchError ?? serviceError ?? staffError ?? membershipError ?? staffServiceError);
  if (!branchRow || !serviceRow || !staffProfile || !membership || !staffService) return fail(404, 'service_unavailable', 'That branch, service or stylist is unavailable.');
  const { error: expiryError } = await db.rpc('expire_guest_booking_holds', { p_salon: salonId, p_branch: branch });
  if (expiryError) return dbFail(expiryError);
  const { data, error } = await db.rpc('get_slots_for_salon', {
    p_salon: salonId, p_branch: branch, p_service: service, p_staff: staff, p_date: date
  });
  if (error) return dbFail(error);
  const response = ok((data as { slot: string }[] | string[] | null ?? []).map((row) => typeof row === 'string' ? row : row.slot));
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
