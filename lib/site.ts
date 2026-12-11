import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { getSettings } from '@/lib/settings';

export { BOOK_HREF } from '@/lib/site-const';

export type PublicService = { id: string; name: string; description: string | null; durationMin: number; price: number; image: string | null };
export type PublicStylist = { id: string; name: string; bio: string | null; photo: string | null };
export type PublicPhoto = { id: string; url: string; alt: string; caption: string | null };

// Everything the public pages show comes from the database. Nothing is invented: empty tables simply hide their section.
export async function getPublicSite(galleryLimit = 60) {
  try { return await load(galleryLimit); }
  catch (e) {
    // Never take the public website down because the database is unreachable (or not configured while building).
    console.error('[site] could not load public data:', (e as Error).message);
    return { settings: { salonName: 'Lilland Salon', phone: '', address: '', openingHours: '', leadMinutes: 60, cancelHours: 2, depositPercent: 30, paymentHoldMinutes: 10, managerRefundLimit: 0 }, services: [] as PublicService[], stylists: [] as PublicStylist[], photos: [] as PublicPhoto[] };
  }
}

async function load(galleryLimit: number) {
  const db = admin();
  const { data: salon, error: salonError } = await db.from('salons')
    .select('id').eq('slug', 'lilland-salon').eq('active', true).maybeSingle();
  if (salonError || !salon) throw new Error('default_salon_unavailable');
  const { data: branch, error: branchError } = await db.from('salon_branches')
    .select('id').eq('salon_id', salon.id).eq('active', true).eq('is_primary', true).maybeSingle();
  if (branchError || !branch) throw new Error('default_branch_unavailable');
  const [settings, svc, st, links, gal] = await Promise.all([
    getSettings(salon.id),
    db.from('salon_services').select('id,name,description,duration_min,price,image_path').eq('salon_id', salon.id).eq('active', true).is('deleted_at', null).order('price'),
    db.from('staff_profiles').select('user_id,bio,photo_path,profiles(full_name)').eq('salon_id', salon.id).eq('branch_id', branch.id).eq('active', true),
    db.from('staff_services').select('staff_id').eq('salon_id', salon.id),
    db.from('gallery_images').select('id,path,alt,caption').eq('salon_id', salon.id).order('sort_order', { ascending: false }).limit(galleryLimit)
  ]);
  const services: PublicService[] = (svc.data ?? []).map((s: any) => ({ id: s.id, name: s.name, description: s.description, durationMin: s.duration_min, price: s.price, image: mediaUrl(s.image_path) }));
  const offering = new Set((links.data ?? []).map((l: any) => l.staff_id));
  const stylists: PublicStylist[] = (st.data ?? [])
    .filter((s: any) => offering.has(s.user_id) && s.profiles?.full_name)
    .map((s: any) => ({ id: s.user_id, name: s.profiles.full_name as string, bio: s.bio, photo: mediaUrl(s.photo_path) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const photos: PublicPhoto[] = (gal.data ?? []).flatMap((g: any) => { const url = mediaUrl(g.path); return url ? [{ id: g.id, url, alt: g.alt || 'Salon photo', caption: g.caption }] : []; });
  return { settings, services, stylists, photos };
}

export const mapsLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
