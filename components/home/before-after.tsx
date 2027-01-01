'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

// `sample` marks stand-in pictures that are not the salon's own client work.
export type Pair = { name: string; before: string; after: string; sample?: boolean };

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
    const duration = 2400;
    const animate = (now: number) => {
      const progress = Math.min((now - started) / duration, 1);
      // Ease smoothly from the midpoint to the completed result.
      const eased = 1 - Math.pow(1 - progress, 3);
      setAt(50 + eased * 50);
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
    <Image src={pair[which]} alt={`${pair.name}, ${which === 'before' ? 'first reference photo' : 'second reference photo'}`} fill sizes="(min-width:768px) 700px, 95vw" className="object-cover" />
  );

  return (
    <figure className="mx-auto max-w-3xl">
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-line shadow-lifted has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand">
        <div className="absolute inset-0">{side('after')}</div>
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{side('before')}</div>
        <span className="badge absolute left-3 top-3 bg-card">Style reference</span><span className="badge absolute right-3 top-3 bg-card">Salon styling</span>
        <span aria-hidden className="absolute inset-y-0 w-0.5 bg-card" style={{ left: `${at}%` }}><span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink text-ink-fg">↔</span></span>
        <input
          type="range"
          min={0}
          max={100}
          value={at}
          onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }}
          onPointerDown={() => setPlaying(false)}
          aria-label="Reveal stock salon photo references"
          aria-valuetext={`${Math.round(at)}% first reference visible`}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => { setAt(50); setPlaying(true); }}
          disabled={playing}
          className="btn-gold btn-sm"
        >
          {playing ? 'Revealing salon photos…' : 'Replay photo reveal'}
        </button>
        <span className="text-xs text-muted">Drag to reveal the second stock photo.</span>
      </div>
      <figcaption className="mt-3 text-center text-sm text-muted">{pair.sample ? 'Unsplash stock photos for inspiration — not a documented client transformation.' : pair.name}</figcaption>
      {pairs.length > 1 && <div className="mt-3 flex flex-wrap justify-center gap-2">{pairs.map((p, n) => <button key={p.name} type="button" aria-pressed={n === i} onClick={() => { setPlaying(false); setI(n); setAt(50); }} className="btn-ghost btn-sm aria-pressed:!bg-ink aria-pressed:!text-ink-fg">{p.name}</button>)}</div>}
    </figure>
  );
}
