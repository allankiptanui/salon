'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Photo } from '@/components/site/photo';
import { Dialog } from '@/components/ui/dialog';
import { BOOK_HREF } from '@/lib/site-const';
import type { PublicPhoto, PublicStylist } from '@/lib/site';

export function Stylists({ stylists }: { stylists: PublicStylist[] }) {
  const [i, setI] = useState(0);
  const p = stylists[i];
  return (
    <div className="grid items-center gap-8 md:grid-cols-[0.8fr_1.2fr]">
      <div key={p.id} className="animate-pop"><Photo src={p.photo} alt={p.name} sizes="(min-width:768px) 35vw, 90vw" className="mx-auto aspect-[4/5] w-full max-w-sm rounded-t-[999px] rounded-b-3xl border border-line" /></div>
      <div>
        <div aria-live="polite"><h3 className="text-4xl font-semibold">{p.name}</h3>{p.bio && <p className="mt-3 max-w-md text-muted">{p.bio}</p>}</div>
        <Link href={BOOK_HREF} className="btn mt-6">Book an appointment</Link>
        <div className="mt-8 flex flex-wrap gap-3">
          {stylists.map((s, n) => (
            <button key={s.id} type="button" onClick={() => setI(n)} aria-pressed={n === i} aria-label={s.name} className="rounded-full border-2 border-transparent p-0.5 transition hover:-translate-y-1 aria-pressed:border-brand">
              <Photo src={s.photo} alt={s.name} sizes="64px" className="h-16 w-16 rounded-full" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Gallery({ photos }: { photos: PublicPhoto[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const rail = useRef<HTMLUListElement>(null);
  const scroll = (d: number) => rail.current?.scrollBy({ left: d * rail.current.clientWidth * 0.8 });
  const step = (d: number) => setOpen((n) => (n === null ? n : (n + d + photos.length) % photos.length));
  const round = 'inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card hover:bg-champagne';
  const p = open === null ? null : photos[open];
  return (
    <>
      <ul ref={rail} className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-4">
        {photos.map((x, n) => (
          <li key={x.id} className="w-[70%] shrink-0 snap-start sm:w-[40%] lg:w-[28%]"><button type="button" onClick={() => setOpen(n)} aria-label={`View ${x.alt}`} className="group block w-full"><Photo src={x.url} alt={x.alt} sizes="(min-width:1024px) 28vw, 70vw" className="aspect-[3/4] rounded-3xl" /></button></li>
        ))}
      </ul>
      <div className="mt-2 flex justify-end gap-2"><button type="button" className={round} onClick={() => scroll(-1)} aria-label="Scroll back"><ChevronLeft size={18} aria-hidden /></button><button type="button" className={round} onClick={() => scroll(1)} aria-label="Scroll forward"><ChevronRight size={18} aria-hidden /></button></div>
      <Dialog open={!!p} onClose={() => setOpen(null)} labelledBy="home-photo">
        {p && <div className="p-4" onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }}>
          <Photo src={p.url} alt={p.alt} sizes="450px" className="aspect-[3/4] max-h-[70dvh] w-full rounded-2xl" />
          <p id="home-photo" className="mt-3 text-sm">{p.caption || p.alt}</p>
          <div className="mt-3 flex justify-between"><button type="button" className={round} onClick={() => step(-1)} aria-label="Previous photo"><ChevronLeft size={18} aria-hidden /></button><button type="button" className={round} onClick={() => setOpen(null)} aria-label="Close"><X size={18} aria-hidden /></button><button type="button" className={round} onClick={() => step(1)} aria-label="Next photo"><ChevronRight size={18} aria-hidden /></button></div>
        </div>}
      </Dialog>
    </>
  );
}
