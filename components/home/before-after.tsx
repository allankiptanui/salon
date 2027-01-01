'use client';
import Image from 'next/image';
import { useState } from 'react';

// `sample` marks stand-in pictures that are not the salon's own client work.
export type Pair = { name: string; before: string; after: string; sample?: boolean };

export function BeforeAfter({ pairs }: { pairs: Pair[] }) {
  const [at, setAt] = useState(50);
  const [i, setI] = useState(0);
  const pair = pairs[i];
  if (!pair) return null;
  const side = (which: 'before' | 'after') => (
    <Image src={pair[which]} alt={`${pair.name}, ${which}`} fill sizes="(min-width:768px) 700px, 95vw" className="object-cover" />
  );
  return (
    <figure className="mx-auto max-w-3xl">
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-line shadow-lifted has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand">
        <div className="absolute inset-0">{side('after')}</div>
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{side('before')}</div>
        <span className="badge absolute left-3 top-3 bg-card">Before</span><span className="badge absolute right-3 top-3 bg-card">After</span>
        <span aria-hidden className="absolute inset-y-0 w-0.5 bg-card" style={{ left: `${at}%` }}><span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink text-ink-fg">↔</span></span>
        <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="Compare before and after" aria-valuetext={`${at}% before`} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
      </div>
      <figcaption className="mt-4 text-center text-sm text-muted">{pair.sample ? 'Sample photos, not a client result. Drag to compare.' : pair.name}</figcaption>
      {pairs.length > 1 && <div className="mt-3 flex flex-wrap justify-center gap-2">{pairs.map((p, n) => <button key={p.name} type="button" aria-pressed={n === i} onClick={() => { setI(n); setAt(50); }} className="btn-ghost btn-sm aria-pressed:!bg-ink aria-pressed:!text-ink-fg">{p.name}</button>)}</div>}
    </figure>
  );
}
