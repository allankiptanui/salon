import Image from 'next/image';
import { initials } from '@/lib/salon/format';

// A stored photo, or a calm text-led fallback when there isn't one yet (never a stock image).
export function Photo({ src, alt, sizes, className = '', priority = false }: { src: string | null; alt: string; sizes: string; className?: string; priority?: boolean }) {
  return (
    <div className={`relative overflow-hidden bg-champagne ${className}`}>
      {src ? <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover transition duration-700 group-hover:scale-[1.03]" />
        : <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-champagne to-card font-display text-3xl text-gold/70">{initials(alt)}</span>}
    </div>
  );
}
