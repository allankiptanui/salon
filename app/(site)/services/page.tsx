import Link from 'next/link';
import type { Metadata } from 'next';
import { BOOK_HREF, getPublicSite } from '@/lib/site';
import { duration, kes } from '@/lib/salon/format';
import { Photo } from '@/components/site/photo';
import { EmptyState } from '@/components/ui/empty-state';

export const revalidate = 300;
export const metadata: Metadata = { title: 'Services and prices', description: 'Every service with its duration and price. Book online in under a minute.', alternates: { canonical: '/services' } };

export default async function Services() {
  const { services } = await getPublicSite(1);
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <p className="eyebrow">Menu</p>
      <h1 className="mt-2 text-5xl font-semibold">Services and prices</h1>
      <p className="mt-3 max-w-xl text-muted">Prices are in Kenyan shillings. Choose a service when you book and you will see the times each stylist has free.</p>
      {!services.length ? <div className="mt-10"><EmptyState title="Our menu is being updated" text="Please check back shortly." /></div> : (
        <ul className="mt-10 divide-y divide-line rounded-3xl border border-line bg-card shadow-soft">
          {services.map((v) => (
            <li key={v.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
              {v.image && <Photo src={v.image} alt={v.name} sizes="160px" className="aspect-[4/3] w-full shrink-0 rounded-2xl sm:w-40" />}
              <div className="flex-1"><h2 className="text-2xl font-semibold">{v.name}</h2>{v.description && <p className="mt-1 text-sm text-muted">{v.description}</p>}
                <p className="mt-1 text-sm text-muted">{duration(v.durationMin)}</p></div>
              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end"><p className="font-display text-2xl font-semibold text-brand">{kes(v.price)}</p><Link href={BOOK_HREF} className="btn btn-sm">Book</Link></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
