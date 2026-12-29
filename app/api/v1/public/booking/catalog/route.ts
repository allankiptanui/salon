import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getPublicSalonId, isPublicSalonSlug, publicSalonSlugFromRequest } from '@/lib/salon/public-booking';
import { getSettings } from '@/lib/settings';
import { mediaUrl } from '@/lib/media';
import { rateLimit } from '@/lib/rate-limit';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const ip = trustedClientIp(req.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Online booking is temporarily unavailable.');
  const key = createHash('sha256').update(ip).digest('hex');
  if (!(await rateLimit('guest-catalog:' + key, 60, 60_000))) return fail(429, 'rate_limited', 'Too many requests. Please try again shortly.');

  const slug = publicSalonSlugFromRequest(req);
  if (slug !== null && !isPublicSalonSlug(slug)) return fail(400, 'invalid_salon', 'Choose a valid salon.');
  const salonId = await getPublicSalonId(slug);
  if (!salonId) return fail(503, 'booking_unavailable', 'Online booking is temporarily unavailable.');
  const db = admin();
  const [{ data: branches, error: branchError }, { data: services, error: serviceError }, { data: memberships, error: membershipError }, settings] = await Promise.all([
    db.from('salon_branches').select('id,name,address,is_primary').eq('salon_id', salonId).eq('active', true).order('is_primary', { ascending: false }).order('name'),
    db.from('salon_services').select('id,name,description,duration_min,price,image_path,branch_id').eq('salon_id', salonId).eq('active', true).is('deleted_at', null).order('name'),
    db.from('salon_memberships').select('user_id').eq('salon_id', salonId).eq('role', 'staff').eq('active', true),
    getSettings(salonId)
  ]);
  if (branchError || serviceError || membershipError) return dbFail(branchError ?? serviceError ?? membershipError);
  const branchIds = new Set((branches ?? []).map((b: any) => b.id));
  const staffIds = [...new Set((memberships ?? []).map((m: any) => m.user_id))];
  let links: any[] = [];
  let staffProfiles: any[] = [];
  let profiles: any[] = [];
  if (staffIds.length) {
    const [linksResult, staffResult, profileResult] = await Promise.all([
      db.from('staff_services').select('service_id,staff_id').eq('salon_id', salonId).in('staff_id', staffIds),
      db.from('staff_profiles').select('user_id,branch_id,photo_path').eq('salon_id', salonId).eq('active', true).in('user_id', staffIds),
      db.from('profiles').select('id,full_name').in('id', staffIds)
    ]);
    if (linksResult.error || staffResult.error || profileResult.error) return dbFail(linksResult.error ?? staffResult.error ?? profileResult.error);
    links = linksResult.data ?? [];
    staffProfiles = staffResult.data ?? [];
    profiles = profileResult.data ?? [];
  }
  const servicesForBranch = (services ?? []).filter((service: any) => !service.branch_id || branchIds.has(service.branch_id));
  const staffByService = new Map<string, any[]>();
  for (const link of links) {
    const staff = staffProfiles.find((row) => row.user_id === link.staff_id);
    const profile = profiles.find((row) => row.id === link.staff_id);
    if (!staff || !profile?.full_name) continue;
    const arr = staffByService.get(link.service_id) ?? [];
    if (!arr.some((item) => item.id === link.staff_id)) {
      arr.push({ id: link.staff_id, name: profile.full_name, photo: mediaUrl(staff.photo_path), branchId: staff.branch_id });
    }
    staffByService.set(link.service_id, arr);
  }
  const response = ok({
    branches: branches ?? [],
    services: servicesForBranch.map(({ image_path, ...service }: any) => ({
      ...service,
      image: mediaUrl(image_path),
      staff: (staffByService.get(service.id) ?? []).filter((staff) => branchIds.has(staff.branchId))
    })),
    settings: {
      salonName: settings.salonName,
      cancelHours: settings.cancelHours,
      depositPercent: settings.depositPercent,
      paymentHoldMinutes: settings.paymentHoldMinutes
    }
  });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
