'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

export type Pair = { name: string; before: string; after: string };

export function BeforeAfter({ pairs }: { pairs: Pair[] }) {
  const [at, setAt] = useState(50);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frame = useRef<number | null>(null);
  const pair = pairs[i];

  useEffect(() => {
    if (!playing) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setAt(100);
      setPlaying(false);
      return;
    }

    const started = performance.now();
    const duration = 1900;
    const animate = (now: number) => {
      const progress = Math.min((now - started) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAt(eased * 100);
      if (progress < 1) frame.current = requestAnimationFrame(animate);
      else {
        frame.current = null;
        setPlaying(false);
      }
    };
    frame.current = requestAnimationFrame(animate);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [playing]);

  if (!pair) return null;
  const side = (which: 'before' | 'after') => (
    <Image
      src={pair[which]}
      alt={`${pair.name} — ${which} view`}
      fill
      priority={i === 0}
      sizes="(min-width: 768px) 720px, 94vw"
      className="object-cover"
    />
  );

  return (
    <figure className="mx-auto max-w-4xl">
      <div className="relative isolate aspect-[4/3] overflow-hidden rounded-[1.75rem] border border-line bg-champagne shadow-lifted sm:aspect-[16/10]">
        <div className="absolute inset-0">{side('after')}</div>
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{side('before')}</div>

        <span className="badge absolute left-4 top-4 z-10 border border-white/30 bg-black/65 px-3 py-1.5 text-white shadow-lg">Before</span>
        <span className="badge absolute right-4 top-4 z-10 border border-white/30 bg-black/65 px-3 py-1.5 text-white shadow-lg">After</span>

        <span aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-px bg-white shadow-[0_0_12px_rgba(0,0,0,.55)]" style={{ left: `${at}%` }}>
          <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-ink text-xl text-ink-fg shadow-xl">↔</span>
        </span>

        <div className="absolute inset-x-4 bottom-4 z-20 rounded-full border border-white/30 bg-black/60 px-4 py-2.5 shadow-lg backdrop-blur-md sm:inset-x-8 sm:bottom-6">
          <input
            type="range"
            min={0}
            max={100}
            value={at}
            onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }}
            onPointerDown={() => setPlaying(false)}
            aria-label="Reveal the after photo"
            aria-valuetext={`${Math.round(at)} percent after revealed`}
            className="comparison-range block h-6 w-full cursor-ew-resize"
            style={{ '--comparison-position': `${at}%` } as React.CSSProperties}
          />
          <div aria-hidden className="mt-1 flex justify-between text-[10px] font-semibold uppercase tracking-[0.18em] text-white/90">
            <span>Before</span><span>Drag to reveal</span><span>After</span>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => { setAt(0); setPlaying(true); }}
          disabled={playing}
          className="btn-gold btn-sm min-w-40"
        >
          {playing ? 'Revealing…' : 'Watch the reveal'}
        </button>
        <button type="button" onClick={() => { setPlaying(false); setAt(50); }} className="btn-ghost btn-sm">
          Reset comparison
        </button>
      </div>
      <figcaption className="mt-3 text-center text-sm text-muted">{pair.name}</figcaption>

      {pairs.length > 1 && (
        <div className="mt-5 flex flex-wrap justify-center gap-2" aria-label="Choose a transformation">
          {pairs.map((p, n) => (
            <button key={p.name} type="button" aria-pressed={n === i} onClick={() => { setPlaying(false); setI(n); setAt(50); }} className="btn-ghost btn-sm aria-pressed:!border-brand aria-pressed:!bg-champagne">
              {p.name}
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}
