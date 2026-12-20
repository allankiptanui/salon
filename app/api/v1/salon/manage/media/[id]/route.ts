import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { BUCKET, isSafePath, isTarget } from '@/lib/media';
import { galleryPatch } from '@/lib/salon-schemas';

const uuid = z.string().uuid();

async function canManageBranchTarget(
  db: ReturnType<typeof admin>,
  session: { role: string; branchIds: string[]; salonId: string },
  branchId: string | null
) {
  if (session.role === 'admin') return true;
  if (!branchId || !session.branchIds.includes(branchId)) return false;
  const { data: branch, error } = await db.from('salon_branches')
    .select('id')
    .eq('id', branchId)
    .eq('salon_id', session.salonId)
    .eq('active', true)
    .maybeSingle();
  return !error && !!branch;
}

// Salon-wide gallery captions are restricted to owners/administrators.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('media:manage', { limit: 60 });
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'salon_wide_media_admin_required', 'Only a salon owner or administrator can manage salon-wide gallery media.');
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = galleryPatch.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Descriptions can be up to 160 characters.');
  const { error } = await admin().from('gallery_images').update({ alt: b.data.alt, caption: b.data.caption || null }).eq('id', id).eq('salon_id', g.s.salonId);
  if (error) return fail(500, 'server_error', 'Could not save.');
  return ok({ id });
}

// Remove a photo. Gallery is salon-wide; service/staff media is branch-scoped.
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('media:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  const target = new URL(req.url).searchParams.get('target');
  if (!uuid.safeParse(id).success || !isTarget(target)) return fail(400, 'invalid', 'Bad request.');

  const db = admin();
  let path: string | null = null;
  let targetBranchId: string | null = null;
  if (target === 'gallery') {
    if (g.s.role !== 'admin') return fail(403, 'salon_wide_media_admin_required', 'Only a salon owner or administrator can manage salon-wide gallery media.');
    const { data } = await db.from('gallery_images').select('path').eq('id', id).eq('salon_id', g.s.salonId).maybeSingle();
    if (!data) return fail(404, 'not_found', 'Photo not found.');
    path = data.path;
    const { error } = await db.from('gallery_images').delete().eq('id', id).eq('salon_id', g.s.salonId);
    if (error) return fail(500, 'server_error', 'Could not delete.');
  } else if (target === 'service') {
    const { data } = await db.from('salon_services').select('image_path,branch_id').eq('id', id).eq('salon_id', g.s.salonId).maybeSingle();
    if (!data) return fail(404, 'not_found', 'Service not found.');
    targetBranchId = data.branch_id;
    if (!await canManageBranchTarget(db, g.s, targetBranchId)) {
      return fail(403, 'branch_scope_required', 'You can only manage service media for your assigned active branch. Salon-wide services require an owner or administrator.');
    }
    path = data.image_path;
    let update = db.from('salon_services').update({ image_path: null }).eq('id', id).eq('salon_id', g.s.salonId);
    update = targetBranchId ? update.eq('branch_id', targetBranchId) : update.is('branch_id', null);
    const { error } = await update;
    if (error) return fail(500, 'server_error', 'Could not remove.');
  } else {
    const { data } = await db.from('staff_profiles').select('photo_path,branch_id').eq('user_id', id).eq('salon_id', g.s.salonId).maybeSingle();
    if (!data) return fail(404, 'not_found', 'Stylist not found.');
    targetBranchId = data.branch_id;
    if (!await canManageBranchTarget(db, g.s, targetBranchId)) {
      return fail(403, 'branch_scope_required', 'You can only manage staff media for your assigned active branch.');
    }
    path = data.photo_path;
    let update = db.from('staff_profiles').update({ photo_path: null }).eq('user_id', id).eq('salon_id', g.s.salonId);
    update = targetBranchId ? update.eq('branch_id', targetBranchId) : update.is('branch_id', null);
    const { error } = await update;
    if (error) return fail(500, 'server_error', 'Could not remove.');
  }
  if (isSafePath(path)) await db.storage.from(BUCKET).remove([path]);
  await db.from('audit_logs').insert({
    actor_id: g.s.userId,
    salon_id: g.s.salonId,
    action: `media.${target}.delete`,
    entity: target,
    entity_id: id,
    meta: { branch_id: targetBranchId }
  });
  return ok({ id });
}
