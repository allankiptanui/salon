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

  let dbError: { message?: string } | null = null;
  if (target === 'gallery') {
    const alt = String(form?.get('alt') ?? '').trim().slice(0, 160);
    const { data: last } = await db.from('gallery_images').select('sort_order').eq('salon_id', g.s.salonId).order('sort_order', { ascending: false }).limit(1).maybeSingle();
    ({ error: dbError } = await db.from('gallery_images').insert({ salon_id: g.s.salonId, path, alt, sort_order: (last?.sort_order ?? 0) + 1, created_by: g.s.userId }));
  } else if (target === 'service') {
    let update = db.from('salon_services').update({ image_path: path }).eq('id', entityId).eq('salon_id', g.s.salonId);
    update = targetBranchId ? update.eq('branch_id', targetBranchId) : update.is('branch_id', null);
    ({ error: dbError } = await update);
  } else {
    let update = db.from('staff_profiles').update({ photo_path: path }).eq('user_id', entityId).eq('salon_id', g.s.salonId);
    update = targetBranchId ? update.eq('branch_id', targetBranchId) : update.is('branch_id', null);
    ({ error: dbError } = await update);
  }
  if (dbError) {
    await db.storage.from(BUCKET).remove([path]);
    return fail(500, 'server_error', 'Could not save the image.');
  }
  if (previous) await db.storage.from(BUCKET).remove([previous]);
  await db.from('audit_logs').insert({
    actor_id: g.s.userId,
    salon_id: g.s.salonId,
    action: `media.${target}.upload`,
    entity: target,
    entity_id: entityId,
    meta: { path, branch_id: targetBranchId }
  });
  return ok({ path }, 201);
}
