import Image from 'next/image';
import { initials } from '@/lib/salon/format';

// The salon's own photo when there is one, otherwise animated artwork (never a stock image posing as salon work).
export function ServiceArt({ src, index }: { src?: string | null; index: number }) {
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-champagne">
      {src ? <Image src={src} alt="" fill sizes="(min-width:640px) 45vw, 100vw" className="object-cover transition duration-700 group-hover:scale-110" /> : (
        <svg viewBox="0 0 320 200" aria-hidden className="h-full w-full transition duration-700 group-hover:scale-110" fill="none" strokeLinecap="round">
          <circle cx={index % 2 ? 80 : 240} cy="70" r="66" fill="rgb(var(--gold))" opacity="0.2" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} pathLength={1} className="strand" style={{ animationDelay: `${index * 80 + i * 90}ms` }} stroke={`rgb(var(--${i % 2 ? 'gold' : 'brand'}))`} strokeWidth={i % 2 ? 4 : 9}
              d={`M${-20 + i * 24} ${190 - i * 8}C${70 + i * 20 + (index % 3) * 20} ${20 + i * 14} ${170 - (index % 2) * 40 + i * 12} ${210 - i * 16} ${340} ${30 + i * 30}`} />
          ))}
        </svg>
      )}
    </div>
  );
}

export function Portrait({ src, name }: { src?: string | null; name: string }) {
  return (
    <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-t-[999px] rounded-b-2xl bg-gradient-to-b from-champagne to-card">
      {src ? <Image src={src} alt="" fill sizes="(min-width:1024px) 22vw, 45vw" className="object-cover transition duration-700 group-hover:scale-110" />
        : <span aria-hidden className="absolute inset-0 flex items-center justify-center font-display text-5xl text-brand transition duration-500 group-hover:scale-125">{initials(name)}</span>}
    </span>
  );
}
