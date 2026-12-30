'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.reducedMotion === 'true';

// Content is visible without JavaScript; only blocks still below the fold are hidden, then revealed on scroll.
export function Reveal({ children, className = '', delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || still() || el.getBoundingClientRect().top < innerHeight) return;
    el.classList.add('reveal-hidden');
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.remove('reveal-hidden'); io.disconnect(); } }, { threshold: 0.1 });
    io.observe(el);
    return () => { io.disconnect(); el.classList.remove('reveal-hidden'); };
  }, []);
  return <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

export function Marquee({ items }: { items: string[] }) {
  const [paused, setPaused] = useState(false);
  const group = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-10 pr-10">
      {Array.from({ length: Math.ceil(10 / items.length) }).flatMap((_, r) => items.map((t) => (
        <li key={`${r}-${t}`} aria-hidden={r > 0 || undefined} className="flex items-center gap-10 whitespace-nowrap font-display text-2xl"><span>{t}</span><span aria-hidden className="text-gold">✦</span></li>
      )))}
    </ul>
  );
  return (
    <div className="flex items-center gap-3 border-y border-line bg-champagne/40 py-4">
      <div className="min-w-0 flex-1 overflow-hidden"><div className="marquee flex w-max" data-paused={paused}>{group(false)}{group(true)}</div></div>
      <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play scrolling text' : 'Pause scrolling text'} className="mr-3 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-card">{paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}</button>
    </div>
  );
}

// Soft light that follows the pointer across the hero.
export function Spotlight({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`spotlight ${className}`} onPointerMove={(e) => {
      if (e.pointerType !== 'mouse' || still()) return;
      const r = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`);
      e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`);
    }}>{children}</section>
  );
}
