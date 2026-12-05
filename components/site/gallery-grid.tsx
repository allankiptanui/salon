'use client';
import Image from 'next/image';
import { useCallback, useEffect, useId, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import type { PublicPhoto } from '@/lib/site';

// Responsive photo grid + accessible lightbox (native dialog: Esc closes, focus is trapped; arrow keys move between photos).
export function GalleryGrid({ photos }: { photos: PublicPhoto[] }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const n = photos.length;
  const step = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + n) % n)), [n]);

  useEffect(() => {
    if (at === null) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [at, step]);

  const cur = at === null ? null : photos[at];
  return (
    <>
      <ul className="columns-2 gap-3 sm:columns-3 lg:columns-4 [&>li]:mb-3">
        {photos.map((p, i) => (
          <li key={p.id} className="break-inside-avoid">
            <button type="button" onClick={() => setAt(i)} aria-label={`Open photo: ${p.alt}`} className="group relative block w-full overflow-hidden rounded-2xl bg-champagne">
              <Image src={p.url} alt={p.alt} width={800} height={i % 3 === 0 ? 1000 : 800} sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
                className="h-auto w-full object-cover transition duration-500 group-hover:scale-[1.03]" loading={i < 4 ? 'eager' : 'lazy'} />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={at !== null} onClose={() => setAt(null)} labelledBy={id} variant="full">
        {cur && (
          <figure className="relative">
            <h2 id={id} className="sr-only">Photo {at! + 1} of {n}</h2>
            <div className="relative mx-auto h-[80dvh] w-full">
              <Image src={cur.url} alt={cur.alt} fill sizes="96vw" className="rounded-2xl object-contain" priority />
            </div>
            {(cur.caption || cur.alt) && <figcaption className="mt-3 text-center text-sm text-white drop-shadow">{cur.caption || cur.alt}</figcaption>}
            <button type="button" onClick={() => setAt(null)} aria-label="Close" className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"><X size={20} aria-hidden /></button>
            {n > 1 && <>
              <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"><ChevronLeft size={22} aria-hidden /></button>
              <button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"><ChevronRight size={22} aria-hidden /></button>
            </>}
          </figure>
        )}
      </Dialog>
    </>
  );
}
