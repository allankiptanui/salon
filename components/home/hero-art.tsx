'use client';
import { Scissors, Sparkles, Flower2 } from 'lucide-react';

// Designed stand-in until the salon uploads photos. Moves only with the pointer, after one entrance animation.
export function HeroArt({ chips }: { chips: { name: string; price: string }[] }) {
  return (
    <div className="hero-art relative mx-auto aspect-[4/5] w-full max-w-sm md:max-w-md">
      <div aria-hidden className="depth-1 absolute inset-0 overflow-hidden rounded-t-[999px] rounded-b-3xl border border-line bg-gradient-to-b from-champagne to-card shadow-lifted">
        <svg viewBox="0 0 400 500" className="h-full w-full" fill="none" strokeLinecap="round" preserveAspectRatio="xMidYMid slice">
          <circle cx="200" cy="190" r="120" fill="rgb(var(--gold))" opacity="0.14" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <path key={i} pathLength={1} className="strand" style={{ animationDelay: `${i * 120}ms` }} stroke={`rgb(var(--${i % 2 ? 'gold' : 'brand'}))`} strokeWidth={i % 3 ? 3 : 7}
              d={`M${120 + i * 24} 60C${40 + i * 30} 180 ${330 - i * 18} 250 ${150 + i * 20} 350S${90 + i * 36} 450 ${130 + i * 22} 520`} />
          ))}
        </svg>
      </div>
      <span aria-hidden className="depth-2 absolute -left-3 top-16 flex h-14 w-14 items-center justify-center rounded-full border border-line bg-card text-brand shadow-lifted"><Scissors size={24} /></span>
      <span aria-hidden className="depth-3 absolute -right-2 top-1/3 flex h-12 w-12 items-center justify-center rounded-full border border-line bg-card text-brand shadow-lifted"><Sparkles size={20} /></span>
      <span aria-hidden className="depth-2 absolute -right-1 bottom-10 flex h-16 w-16 items-center justify-center rounded-full bg-ink text-ink-fg shadow-lifted"><Flower2 size={26} /></span>
      <ul className="depth-3 absolute -left-2 bottom-6 space-y-2">
        {chips.map((c, i) => (
          <li key={c.name} className="animate-rise rounded-2xl border border-line bg-card/95 px-4 py-2 text-sm shadow-lifted" style={{ animationDelay: `${600 + i * 180}ms` }}>
            <span className="block font-medium">{c.name}</span><span className="text-brand">{c.price}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
