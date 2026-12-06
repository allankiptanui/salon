import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { GalleryManager } from '@/components/media/gallery-manager';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';

export const dynamic = 'force-dynamic';

export default async function Gallery() {
  const s = await requireRole(['manager', 'admin']);
  const { data } = await admin().from('gallery_images').select('id,path,alt,caption').eq('salon_id', s.salonId).order('sort_order', { ascending: false });
  const items = (data ?? []).flatMap((g: any) => { const url = mediaUrl(g.path); return url ? [{ id: g.id, url, alt: g.alt, caption: g.caption }] : []; });
  return (
    <>
      <PageHeader title="Gallery" description="Photos shown on your public website. Newest first." />
      <GalleryManager items={items} />
      {!items.length && <div className="mt-6"><EmptyState title="No photos yet" text="Add photos of your work and they appear on the website straight away. Until then, visitors see the page without a gallery." /></div>}
    </>
  );
}
