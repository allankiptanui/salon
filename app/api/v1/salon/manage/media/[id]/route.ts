import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { BUCKET, isSafePath, isTarget } from '@/lib/media';
import { galleryPatch } from '@/lib/salon-schemas';

const uuid = z.string().uuid();

// Edit a gallery image's description / caption (alt text matters for accessibility and SEO).
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('media:manage', { limit: 60 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = galleryPatch.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Descriptions can be up to 160 characters.');
  const { error } = await admin().from('gallery_images').update({ alt: b.data.alt, caption: b.data.caption || null }).eq('id', id).eq('salon_id', g.s.salonId);
  if (error) return fail(500, 'server_error', 'Could not save.');
  return ok({ id });
}

// Remove a photo. target=gallery (id = image id) | service | staff (id = the service / stylist: clears their photo).
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('media:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  const target = new URL(req.url).searchParams.get('target');
  if (!uuid.safeParse(id).success || !isTarget(target)) return fail(400, 'invalid', 'Bad request.');

  const db = admin();
  let path: string | null = null;
  if (target === 'gallery') {
    const { data } = await db.from('gallery_images').select('path').eq('id', id).eq('salon_id', g.s.salonId).maybeSingle();
    if (!data) return fail(404, 'not_found', 'Photo not found.');
    path = data.path;
    const { error } = await db.from('gallery_images').delete().eq('id', id).eq('salon_id', g.s.salonId);
    if (error) return fail(500, 'server_error', 'Could not delete.');
  } else if (target === 'service') {
    const { data } = await db.from('salon_services').select('image_path').eq('id', id).eq('salon_id', g.s.salonId).maybeSingle();
    path = data?.image_path ?? null;
    const { error } = await db.from('salon_services').update({ image_path: null }).eq('id', id).eq('salon_id', g.s.salonId);
    if (error) return fail(500, 'server_error', 'Could not remove.');
  } else {
    const { data } = await db.from('staff_profiles').select('photo_path').eq('user_id', id).eq('salon_id', g.s.salonId).maybeSingle();
    path = data?.photo_path ?? null;
    const { error } = await db.from('staff_profiles').update({ photo_path: null }).eq('user_id', id).eq('salon_id', g.s.salonId);
    if (error) return fail(500, 'server_error', 'Could not remove.');
  }
  if (isSafePath(path)) await db.storage.from(BUCKET).remove([path]);
  await db.from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: `media.${target}.delete`, entity: target, entity_id: id });
  return ok({ id });
}
