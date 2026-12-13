import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { getSettings } from '@/lib/settings';

export { BOOK_HREF } from '@/lib/site-const';

export type PublicService = { id: string; name: string; description: string | null; durationMin: number; price: number; image: string | null };
export type PublicStylist = { id: string; name: string; bio: string | null; photo: string | null };
export type PublicPhoto = { id: string; url: string; alt: string; caption: string | null };
export type PublicBranch = { id: string; name: string; address: string | null; isPrimary: boolean };
export type PublicPolicy = { id: string; policy_key: string; version: number; title: string; content: string; effective_from: string; published_at: string | null };

// Everything the public pages show comes from the database. Nothing is invented: empty tables simply hide their section.
export async function getPublicSite(galleryLimit = 60) {
  try { return await load(galleryLimit); }
  catch (e) {
    // Never take the public website down because the database is unreachable (or not configured while building).
    console.error('[site] could not load public data:', (e as Error).message);
    return { settings: { salonName: 'Lilland Salon', phone: '', address: '', openingHours: '', leadMinutes: 60, cancelHours: 2, depositPercent: 30, paymentHoldMinutes: 10, managerRefundLimit: 0 }, services: [] as PublicService[], stylists: [] as PublicStylist[], photos: [] as PublicPhoto[], branches: [] as PublicBranch[] };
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
  const [settings, svc, st, links, gal, branchRows] = await Promise.all([
    getSettings(salon.id),
    db.from('salon_services').select('id,name,description,duration_min,price,image_path').eq('salon_id', salon.id).eq('active', true).is('deleted_at', null).order('price'),
    db.from('staff_profiles').select('user_id,bio,photo_path,profiles(full_name)').eq('salon_id', salon.id).eq('branch_id', branch.id).eq('active', true),
    db.from('staff_services').select('staff_id').eq('salon_id', salon.id),
    db.from('gallery_images').select('id,path,alt,caption').eq('salon_id', salon.id).order('sort_order', { ascending: false }).limit(galleryLimit),
    db.from('salon_branches').select('id,name,address,is_primary').eq('salon_id', salon.id).eq('active', true).order('is_primary', { ascending: false }).order('name')
  ]);
  const services: PublicService[] = (svc.data ?? []).map((s: any) => ({ id: s.id, name: s.name, description: s.description, durationMin: s.duration_min, price: s.price, image: mediaUrl(s.image_path) }));
  const offering = new Set((links.data ?? []).map((l: any) => l.staff_id));
  const stylists: PublicStylist[] = (st.data ?? [])
    .filter((s: any) => offering.has(s.user_id) && s.profiles?.full_name)
    .map((s: any) => ({ id: s.user_id, name: s.profiles.full_name as string, bio: s.bio, photo: mediaUrl(s.photo_path) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const photos: PublicPhoto[] = (gal.data ?? []).flatMap((g: any) => { const url = mediaUrl(g.path); return url ? [{ id: g.id, url, alt: g.alt || 'Salon photo', caption: g.caption }] : []; });
  const branches: PublicBranch[] = (branchRows.data ?? []).map((b: any) => ({ id: b.id, name: b.name, address: b.address, isPrimary: Boolean(b.is_primary) }));
  return { settings, services, stylists, photos, branches };
}

export const mapsLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;


/** Returns only current, published public-facing policy versions. Drafts are never exposed. */
export async function getPublishedPublicPolicies(policyKeys: string[]): Promise<PublicPolicy[]> {
  try {
    const db = admin();
    const { data: salon, error: salonError } = await db.from('salons')
      .select('id').eq('slug', 'lilland-salon').eq('active', true).maybeSingle();
    if (salonError || !salon || !policyKeys.length) return [];
    const { data, error } = await db.from('salon_policy_versions')
      .select('id,policy_key,version,title,content,effective_from,published_at')
      .eq('salon_id', salon.id).eq('status', 'published')
      .lte('effective_from', new Date().toISOString())
      .in('policy_key', policyKeys).order('version', { ascending: false });
    if (error) return [];
    const latest = new Map<string, PublicPolicy>();
    for (const row of (data ?? []) as PublicPolicy[]) if (!latest.has(row.policy_key)) latest.set(row.policy_key, row);
    return [...latest.values()];
  } catch (error) {
    console.error('[site] public policy lookup failed:', (error as Error).message);
    return [];
  }
}
