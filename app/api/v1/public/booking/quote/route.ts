import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getPublicSalonId, isPublicSalonSlug } from '@/lib/salon/public-booking';
import { resolveServicePrice } from '@/lib/salon/age-pricing';
import { rateLimit } from '@/lib/rate-limit';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const branchId = params.get('branch') ?? '';
  const serviceId = params.get('service') ?? '';
  const rawAge = params.get('age') ?? '';
  const salonSlug = params.get('salon');
  const age = /^\d{1,3}$/.test(rawAge) ? Number(rawAge) : Number.NaN;
  if (salonSlug !== null && !isPublicSalonSlug(salonSlug)) return fail(400, 'invalid_salon', 'Choose a valid salon.');
  if (!/^[0-9a-f-]{36}$/i.test(branchId) || !/^[0-9a-f-]{36}$/i.test(serviceId) || !Number.isInteger(age) || age < 0 || age > 120) {
    return fail(400, 'invalid_quote_request', 'Choose a valid branch, service and age.');
  }
  const ip = trustedClientIp(req.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Online booking is temporarily unavailable.');
  if (!(await rateLimit('guest-quote:' + createHash('sha256').update(ip).digest('hex'), 60, 60_000))) return fail(429, 'rate_limited', 'Too many price requests.');
  const salonId = await getPublicSalonId(salonSlug);
  if (!salonId) return fail(503, 'booking_unavailable', 'Online booking is temporarily unavailable.');
  const db = admin();
  const [{ data: branch, error: branchError }, { data: service, error: serviceError }, { data: categories, error: categoryError }, { data: variants, error: variantError }, { data: salon, error: salonError }] = await Promise.all([
    db.from('salon_branches').select('id').eq('id', branchId).eq('salon_id', salonId).eq('active', true).maybeSingle(),
    db.from('salon_services').select('id,price,branch_id').eq('id', serviceId).eq('salon_id', salonId).eq('active', true).is('deleted_at', null).maybeSingle(),
    db.from('salon_age_categories').select('id,category_key,label,min_age,max_age,active').eq('salon_id', salonId).eq('active', true),
    db.from('service_price_variants').select('branch_id,age_category_id,price,active,effective_from,effective_to').eq('salon_id', salonId).eq('service_id', serviceId).eq('active', true),
    db.from('salons').select('currency').eq('id', salonId).maybeSingle()
  ]);
  if (branchError || serviceError || categoryError || variantError || salonError) return dbFail(branchError ?? serviceError ?? categoryError ?? variantError ?? salonError);
  if (!branch || !service || (service.branch_id && service.branch_id !== branchId)) return fail(404, 'service_unavailable', 'That service is not available at this branch.');
  const resolved = resolveServicePrice({
    age, branchId, basePrice: service.price,
    categories: (categories ?? []).map((row: any) => ({ id: row.id, key: row.category_key, minAge: row.min_age, maxAge: row.max_age, active: row.active })),
    variants: (variants ?? []).map((row: any) => ({ branchId: row.branch_id, categoryId: row.age_category_id, price: row.price, active: row.active, startsOn: row.effective_from, endsOn: row.effective_to }))
  });
  if (!resolved) return fail(409, 'age_price_not_configured', 'The salon has not configured a valid price for this age and service. Please contact reception.');
  const category = (categories ?? []).find((row: any) => row.id === resolved.category.id);
  const response = ok({ price: resolved.price, currency: String(salon?.currency ?? 'KES').trim().toUpperCase(), categoryLabel: category?.label ?? resolved.category.key });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
