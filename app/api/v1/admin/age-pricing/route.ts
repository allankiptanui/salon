import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';
import { validateAgeCategories, type AgeCategory } from '@/lib/salon/age-pricing';

const categorySchema = z.object({
  kind: z.literal('category'),
  id: z.string().uuid().optional(),
  key: z.enum(['child','teen','adult']),
  label: z.string().trim().min(1).max(50),
  minAge: z.number().int().min(0).max(120),
  maxAge: z.number().int().min(0).max(120).nullable(),
  active: z.boolean().default(true)
});
const priceSchema = z.object({
  kind: z.literal('price'),
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().nullable(),
  serviceId: z.string().uuid(),
  categoryId: z.string().uuid(),
  price: z.number().int().min(0).max(1000000),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  active: z.boolean().default(true)
});
const schema = z.discriminatedUnion('kind', [categorySchema, priceSchema]);

export async function POST(req: Request) {
  const g = await authed(20);
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'forbidden', 'Only an administrator can configure age categories and service prices.');
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Check the age category or service price details.');
  const db = admin();

  if (parsed.data.kind === 'category') {
    const input = parsed.data;
    if (input.maxAge !== null && input.maxAge < input.minAge) return fail(400, 'invalid_age_range', 'The maximum age must be greater than or equal to the minimum age.');
    const { data: existing, error } = await db.from('salon_age_categories')
      .select('id,category_key,label,min_age,max_age,active')
      .eq('salon_id', g.s.salonId);
    if (error) return dbFail(error);
    const candidate = {
      id: input.id ?? 'new-category',
      key: input.key, minAge: input.minAge, maxAge: input.maxAge, active: input.active
    };
    const categories: AgeCategory[] = (existing ?? [])
      .filter((row: any) => row.id !== input.id && row.category_key !== input.key)
      .map((row: any) => ({ id: row.id, key: row.category_key, minAge: row.min_age, maxAge: row.max_age, active: row.active }));
    categories.push(candidate);
    const errors = validateAgeCategories(categories);
    if (errors.length) return fail(409, 'overlapping_age_categories', errors[0]);
    const priorCategory = existing?.find((row: any) => row.category_key === input.key);
    const categoryId = input.id ?? priorCategory?.id;
    const values = {
      salon_id: g.s.salonId, category_key: input.key, label: input.label,
      min_age: input.minAge, max_age: input.maxAge, active: input.active, updated_at: new Date().toISOString()
    };
    const write = categoryId
      ? await db.from('salon_age_categories').update(values).eq('salon_id',g.s.salonId).eq('id',categoryId).select('id').maybeSingle()
      : await db.from('salon_age_categories').insert(values).select('id').single();
    if (write.error) return dbFail(write.error);
    if (!write.data) return fail(404, 'category_not_found', 'Age category not found.');
    await db.from('audit_logs').insert({
      actor_id:g.s.userId,salon_id:g.s.salonId,action:'pricing.age_category_saved',
      entity:'salon_age_category',entity_id:write.data.id,meta:{key:input.key,label:input.label,min_age:input.minAge,max_age:input.maxAge,active:input.active}
    });
    return ok({ id: write.data.id, kind: 'category' }, 201);
  }

  const input = parsed.data;
  if (input.effectiveTo && input.effectiveTo < input.effectiveFrom) return fail(400, 'invalid_effective_range', 'The end date cannot be before the start date.');
  const [{ data: service, error: serviceError }, { data: category, error: categoryError }, { data: branch, error: branchError }] = await Promise.all([
    db.from('salon_services').select('id').eq('id',input.serviceId).eq('salon_id',g.s.salonId).eq('active',true).is('deleted_at',null).maybeSingle(),
    db.from('salon_age_categories').select('id').eq('id',input.categoryId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle(),
    input.branchId ? db.from('salon_branches').select('id').eq('id',input.branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle() : Promise.resolve({data:{id:null},error:null})
  ]);
  if (serviceError || categoryError || branchError) return dbFail(serviceError ?? categoryError ?? branchError);
  if (!service || !category || (input.branchId && !branch)) return fail(400, 'invalid_price_scope', 'Choose an active service, age category and branch belonging to this salon.');
  let lookup = db.from('service_price_variants').select('id')
    .eq('salon_id',g.s.salonId).eq('service_id',input.serviceId).eq('age_category_id',input.categoryId)
    .eq('effective_from',input.effectiveFrom);
  lookup = input.branchId ? lookup.eq('branch_id',input.branchId) : lookup.is('branch_id',null);
  const { data: prior, error: priorError } = await lookup.maybeSingle();
  if (priorError) return dbFail(priorError);
  const values = {
    salon_id:g.s.salonId,branch_id:input.branchId,service_id:input.serviceId,
    age_category_id:input.categoryId,price:input.price,currency:'KES',
    active:input.active,effective_from:input.effectiveFrom,effective_to:input.effectiveTo,
    created_by:g.s.userId
  };
  const write = prior?.id
    ? await db.from('service_price_variants').update(values).eq('id',prior.id).eq('salon_id',g.s.salonId).select('id').single()
    : await db.from('service_price_variants').insert(values).select('id').single();
  if (write.error) return dbFail(write.error);
  await db.from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:'pricing.service_variant_saved',
    entity:'service_price_variant',entity_id:write.data.id,
    meta:{branch_id:input.branchId,service_id:input.serviceId,age_category_id:input.categoryId,price:input.price,effective_from:input.effectiveFrom,effective_to:input.effectiveTo,active:input.active}
  });
  return ok({ id: write.data.id, kind: 'price' }, 201);
}
