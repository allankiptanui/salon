import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

const branchBody = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(2).max(12).regex(/^[A-Za-z0-9_-]+$/).transform((v) => v.toUpperCase()),
  address: z.string().trim().max(200).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  timezone: z.string().trim().min(1).max(80).default('Africa/Nairobi')
});
const branchPatch = branchBody.partial().extend({
  active: z.boolean().optional(),
  is_primary: z.boolean().optional()
}).refine((v) => Object.keys(v).length > 0, 'No changes supplied');

export async function GET() {
  const g = await guard('user:manage', { limit: 60 });
  if ('res' in g) return g.res;
  const { data, error } = await admin().from('salon_branches')
    .select('id,name,code,address,phone,timezone,active,is_primary,created_at')
    .eq('salon_id', g.s.salonId).order('is_primary', { ascending: false }).order('name');
  if (error) return dbFail(error);
  return ok({ branches: data ?? [] });
}

export async function POST(req: Request) {
  const g = await guard('user:manage', { limit: 20 });
  if ('res' in g) return g.res;
  const b = branchBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid_branch', 'Enter a branch name, a 2–12 character code, and valid contact details.');
  const db = admin();
  const { data, error } = await db.from('salon_branches').insert({
    salon_id: g.s.salonId, name: b.data.name, code: b.data.code,
    address: b.data.address || null, phone: b.data.phone || null,
    timezone: b.data.timezone, active: true, is_primary: false
  }).select('id,name,code,address,phone,timezone,active,is_primary,created_at').single();
  if (error) return dbFail(error);
  await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'branch.create',
    entity: 'salon_branch', entity_id: data.id, meta: { name: data.name, code: data.code }
  });
  return ok({ branch: data }, 201);
}

export async function PATCH(req: Request) {
  const g = await guard('user:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const body = await req.json().catch(() => null);
  const id = z.string().uuid().safeParse(body?.id);
  const parsed = branchPatch.safeParse(body?.changes);
  if (!id.success || !parsed.success) return fail(400, 'invalid_branch', 'Invalid branch or no valid changes supplied.');

  const db = admin();
  const { data: current, error: readError } = await db.from('salon_branches')
    .select('id,name,code,active,is_primary').eq('id', id.data).eq('salon_id', g.s.salonId).maybeSingle();
  if (readError) return dbFail(readError);
  if (!current) return fail(404, 'not_found', 'Branch not found.');

  const changes = parsed.data;
  if (changes.active === false && current.is_primary) {
    return fail(409, 'primary_branch_required', 'Choose another active branch as primary before deactivating this branch.');
  }
  if (changes.active === false && current.active) {
    const [{ count: staffCount, error: staffError }, { count: bookingCount, error: bookingError }] = await Promise.all([
      db.from('staff_profiles').select('user_id', { count: 'exact', head: true })
        .eq('salon_id', g.s.salonId).eq('branch_id', id.data).eq('active', true),
      db.from('appointments').select('id', { count: 'exact', head: true })
        .eq('salon_id', g.s.salonId).eq('branch_id', id.data)
        .in('status', ['pending', 'confirmed']).gt('starts_at', new Date().toISOString())
    ]);
    if (staffError || bookingError) return dbFail(staffError ?? bookingError);
    if ((staffCount ?? 0) > 0 || (bookingCount ?? 0) > 0) {
      return fail(409, 'branch_in_use', 'Reassign active stylists and resolve future confirmed or pending bookings before deactivating this branch.');
    }
  }
  if (changes.is_primary === true && changes.active === false) {
    return fail(400, 'invalid_branch', 'A primary branch must be active.');
  }

  const { is_primary, ...fields } = changes;
  const patch: Record<string, unknown> = { ...fields };
  if (fields.address !== undefined) patch.address = fields.address || null;
  if (fields.phone !== undefined) patch.phone = fields.phone || null;

  let previousPrimary: string | null = null;
  if (is_primary === true && !current.is_primary) {
    const { data: oldPrimary, error: primaryReadError } = await db.from('salon_branches')
      .select('id').eq('salon_id', g.s.salonId).eq('is_primary', true).maybeSingle();
    if (primaryReadError) return dbFail(primaryReadError);
    previousPrimary = oldPrimary?.id ?? null;
    if (previousPrimary) {
      const { error } = await db.from('salon_branches').update({ is_primary: false })
        .eq('id', previousPrimary).eq('salon_id', g.s.salonId);
      if (error) return dbFail(error);
    }
    patch.is_primary = true;
  }

  const { data: updated, error: updateError } = await db.from('salon_branches').update(patch)
    .eq('id', id.data).eq('salon_id', g.s.salonId)
    .select('id,name,code,address,phone,timezone,active,is_primary,created_at').maybeSingle();
  if (updateError || !updated) {
    if (previousPrimary) {
      await db.from('salon_branches').update({ is_primary: true })
        .eq('id', previousPrimary).eq('salon_id', g.s.salonId);
    }
    return updateError ? dbFail(updateError) : fail(404, 'not_found', 'Branch not found.');
  }

  await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'branch.update',
    entity: 'salon_branch', entity_id: id.data, meta: { before: current, changes }
  });
  return ok({ branch: updated });
}
