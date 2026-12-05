import Link from 'next/link';
import type { Metadata } from 'next';
import { BOOK_HREF, getPublicSite } from '@/lib/site';
import { GalleryGrid } from '@/components/site/gallery-grid';
import { EmptyState } from '@/components/ui/empty-state';

export const revalidate = 300;
export const metadata: Metadata = { title: 'Gallery', description: 'A look at our work.', alternates: { canonical: '/gallery' } };

export default async function GalleryPage() {
  const { photos } = await getPublicSite(60);
  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <p className="eyebrow">Our work</p>
      <h1 className="mt-2 text-5xl font-semibold">Gallery</h1>
      <div className="mt-10">
        {!photos.length ? <EmptyState title="Photos coming soon" text="We are adding pictures of our work." action={<Link href={BOOK_HREF} className="btn">Book an appointment</Link>} /> : <GalleryGrid photos={photos} />}
      </div>
    </div>
  );
}
