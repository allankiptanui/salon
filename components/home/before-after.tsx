'use client';
import Image from 'next/image';
import { useState } from 'react';

export type Pair = { name: string; before: string; after: string };

// Shows real salon photos when a pair exists. Otherwise a drawing that is clearly labelled as one.
function Art({ done }: { done: boolean }) {
  return (
    <svg viewBox="0 0 400 300" className="h-full w-full bg-champagne" aria-hidden preserveAspectRatio="xMidYMid slice">
      <circle cx="200" cy="150" r="62" fill="rgb(var(--card))" />
      <path d="M140 300c0-60 25-80 60-80s60 20 60 80z" fill="rgb(var(--card))" />
      <g fill="none" stroke="rgb(var(--brand))" strokeWidth="9" strokeLinecap="round">
        {done
          ? [0, 14, 28].map((o) => <path key={o} d={`M${138 - o} ${230 + o / 2}C${110 - o} ${120} ${135 - o} ${62 - o} 200 ${72 - o}S${290 + o} ${120} ${262 + o} ${230 + o / 2}`} />)
          : <path d="M140 150l-22-18 20-6-14-30 30 8 2-34 24 22 20-30 18 32 30-18 -2 34 30-6-16 30 24 8-24 16" />}
      </g>
    </svg>
  );
}

export function BeforeAfter({ pairs }: { pairs: Pair[] }) {
  const [at, setAt] = useState(50);
  const [i, setI] = useState(0);
  const pair = pairs[i];
  const side = (which: 'before' | 'after') => pair
    ? <Image src={pair[which]} alt={`${pair.name}, ${which}`} fill sizes="(min-width:768px) 700px, 95vw" className="object-cover" />
    : <Art done={which === 'after'} />;
  return (
    <figure className="mx-auto max-w-3xl">
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-line shadow-lifted has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand">
        <div className="absolute inset-0">{side('after')}</div>
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{side('before')}</div>
        <span className="badge absolute left-3 top-3 bg-card">Before</span><span className="badge absolute right-3 top-3 bg-card">After</span>
        <span aria-hidden className="absolute inset-y-0 w-0.5 bg-card" style={{ left: `${at}%` }}><span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink text-ink-fg">↔</span></span>
        <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="Compare before and after" aria-valuetext={`${at}% before`} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
      </div>
      <figcaption className="mt-4 text-center text-sm text-muted">{pair ? pair.name : 'Illustration only, not a client result. Drag to compare.'}</figcaption>
      {pairs.length > 1 && <div className="mt-3 flex flex-wrap justify-center gap-2">{pairs.map((p, n) => <button key={p.name} type="button" aria-pressed={n === i} onClick={() => { setI(n); setAt(50); }} className="btn-ghost btn-sm aria-pressed:!bg-ink aria-pressed:!text-ink-fg">{p.name}</button>)}</div>}
    </figure>
  );
}
