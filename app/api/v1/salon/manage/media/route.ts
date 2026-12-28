import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { BUCKET, MAX_IMAGE_BYTES, isTarget, newPath, sniffImage } from '@/lib/media';

export const runtime = 'nodejs';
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

// Upload one image. Gallery is salon-wide; service/staff media is branch-scoped.
export async function POST(req: Request) {
  const g = await guard('media:manage', { limit: 30 });
  if ('res' in g) return g.res;

  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_IMAGE_BYTES + 64 * 1024) return fail(413, 'too_large', 'That image is over 5 MB. Please choose a smaller one.');

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const target = form?.get('target');
  const id = form?.get('id');
  if (!(file instanceof File) || !isTarget(target)) return fail(400, 'invalid', 'Choose an image to upload.');
  if (target !== 'gallery' && !uuid.safeParse(id).success) return fail(400, 'invalid', 'Missing item.');
  if (target === 'gallery' && g.s.role !== 'admin') {
    return fail(403, 'salon_wide_media_admin_required', 'Only a salon owner or administrator can manage salon-wide gallery media.');
  }
  if (file.size === 0) return fail(400, 'invalid', 'That file is empty.');
  if (file.size > MAX_IMAGE_BYTES) return fail(413, 'too_large', 'That image is over 5 MB. Please choose a smaller one.');

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return fail(415, 'bad_type', 'Please upload a JPG, PNG or WebP image.');

  const db = admin();
  const entityId = target === 'gallery' ? null : String(id);
  let previous: string | null = null;
  let targetBranchId: string | null = null;
  if (target === 'service') {
    const { data } = await db.from('salon_services').select('image_path,branch_id').eq('id', entityId).eq('salon_id', g.s.salonId).is('deleted_at', null).maybeSingle();
    if (!data) return fail(404, 'not_found', 'Service not found.');
    targetBranchId = data.branch_id;
    if (!await canManageBranchTarget(db, g.s, targetBranchId)) {
      return fail(403, 'branch_scope_required', 'You can only manage service media for your assigned active branch. Salon-wide services require an owner or administrator.');
    }
    previous = data.image_path;
  } else if (target === 'staff') {
    const { data } = await db.from('staff_profiles').select('photo_path,branch_id').eq('user_id', entityId).eq('salon_id', g.s.salonId).maybeSingle();
    if (!data) return fail(404, 'not_found', 'Stylist not found.');
    targetBranchId = data.branch_id;
    if (!await canManageBranchTarget(db, g.s, targetBranchId)) {
      return fail(403, 'branch_scope_required', 'You can only manage staff media for your assigned active branch.');
    }
    previous = data.photo_path;
  }

  const path = `${g.s.salonId}/${newPath(target, entityId, kind.ext, crypto.randomUUID())}`;
  const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: kind.mime, cacheControl: '31536000', upsert: false });
  if (up.error) {
    console.error('upload_error', up.error.message);
    return fail(500, 'upload_failed', 'The upload failed. Check that the storage bucket exists (run migration 0007).');
  }

  if (target === 'gallery') {
    const alt = String(form?.get('alt') ?? '').trim().slice(0, 160);
    const { data: last } = await db.from('gallery_images').select('sort_order').eq('salon_id', g.s.salonId).order('sort_order', { ascending: false }).limit(1).maybeSingle();
    const { error } = await db.from('gallery_images').insert({ salon_id: g.s.salonId, path, alt, sort_order: (last?.sort_order ?? 0) + 1, created_by: g.s.userId });
    if (error) {
      await db.storage.from(BUCKET).remove([path]);
      return fail(500, 'server_error', 'Could not save the image.');
    }
    await db.from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'media.gallery.upload', entity: 'gallery', entity_id: null, meta: { path } });
  } else {
    const { data: oldPath, error } = await db.rpc('set_salon_media_target_for_actor', {
      p_actor: g.s.userId,
      p_salon_id: g.s.salonId,
      p_target: target,
      p_entity_id: String(id),
      p_path: path
    });
    if (error) {
      await db.storage.from(BUCKET).remove([path]);
      if (error.message.includes('branch_scope_required')) return fail(403, 'branch_scope_required', 'You can only manage media for your assigned active branch.');
      if (error.message.includes('not_found')) return fail(404, 'not_found', 'The target was not found.');
      if (error.message.includes('inactive_actor')) return fail(401, 'unauthorized', 'Please sign in.');
      if (error.message.includes('salon_access_required')) return fail(403, 'forbidden', 'You are not allowed to manage media for this salon.');
      if (error.message.includes('invalid_path')) return fail(400, 'invalid_path', 'The media path is invalid.');
      return fail(500, 'server_error', 'Could not save the image.');
    }
    previous = oldPath;
  }
  if (previous) await db.storage.from(BUCKET).remove([previous]);
  return ok({ path }, 201);
}
