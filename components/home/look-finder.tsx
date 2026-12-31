'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Clock, RotateCcw } from 'lucide-react';
import { rememberService } from '@/components/home/quick-book';
import { BOOK_HREF } from '@/lib/site-const';
import { duration, kes } from '@/lib/salon/format';
import type { PublicService } from '@/lib/site';

const KINDS: [string, RegExp][] = [
  ['Hair', /hair|braid|weave|wig|loc|silk|blow|colou?r|cut|twist|relax/i],
  ['Nails', /nail|manicure|pedicure/i],
  ['Face and skin', /facial|skin|makeup|make-up|brow|lash|wax/i],
  ['Relax', /massage|spa/i]
];

// Three taps over the salon's real services. Nothing is stored or sent anywhere.
export function LookFinder({ services }: { services: PublicService[] }) {
  const [picks, setPicks] = useState<number[]>([]);
  const kinds = KINDS.filter(([, re]) => services.some((s) => re.test(s.name)));
  const prices = services.map((s) => s.price).sort((a, b) => a - b);
  const mid = prices[Math.floor((prices.length - 1) / 2)];
  const questions = [
    { q: 'What are you in the mood for?', options: [...kinds.map(([k]) => k), 'Surprise me'] },
    { q: 'How long have you got?', options: ['Up to 1 hour', 'I have time'] },
    { q: 'What budget feels right?', options: [`Up to ${kes(mid)}`, 'Any price'] }
  ];
  const step = picks.length;
  const done = step === questions.length;
  const kind = done ? kinds[picks[0]] : undefined;
  const inKind = services.filter((s) => !kind || kind[1].test(s.name));
  const exact = done ? inKind.filter((s) => (picks[1] === 1 || s.durationMin <= 60) && (picks[2] === 1 || s.price <= mid)) : [];
  const results = (exact.length ? exact : inKind).slice(0, 3);

  return (
    <div className="card mx-auto max-w-3xl !p-6 sm:!p-10">
      <div className="flex items-center gap-3">
        {step > 0 && <button type="button" onClick={() => setPicks(picks.slice(0, -1))} aria-label="Previous question" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line hover:bg-champagne"><ArrowLeft size={18} aria-hidden /></button>}
        <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={3} aria-valuenow={step} className="h-2 flex-1 overflow-hidden rounded-full bg-champagne">
          <div className="h-full origin-left bg-brand transition-transform duration-500" style={{ transform: `scaleX(${step / 3})` }} />
        </div>
      </div>
      <div key={step} aria-live="polite" className="animate-rise pt-7 text-center">
        {!done ? (
          <>
            <h3 className="text-3xl font-semibold">{questions[step].q}</h3>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {questions[step].options.map((o, i) => <button key={o} type="button" onClick={() => setPicks([...picks, i])} className="min-h-14 rounded-full border border-line bg-bg px-7 font-medium transition hover:-translate-y-1 hover:border-brand hover:bg-champagne">{o}</button>)}
            </div>
          </>
        ) : (
          <>
            <h3 className="text-3xl font-semibold">{exact.length ? 'Made for you' : 'Closest we have'}</h3>
            {!exact.length && <p className="mt-2 text-sm text-muted">Nothing matched every answer, so here is what comes near.</p>}
            <ul className="mt-6 grid gap-3 text-left sm:grid-cols-3">
              {results.map((s, i) => (
                <li key={s.id} className="animate-rise flex flex-col rounded-2xl border border-line p-4" style={{ animationDelay: `${i * 120}ms` }}>
                  <p className="font-display text-xl font-semibold">{s.name}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Clock size={13} aria-hidden />{duration(s.durationMin)}</p>
                  <p className="mb-4 mt-2 font-medium text-brand">{kes(s.price)}</p>
                  <Link href={BOOK_HREF} onClick={() => rememberService(s.id)} className="btn mt-auto">Book</Link>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setPicks([])} className="link mt-5 inline-flex items-center gap-1.5 text-sm"><RotateCcw size={14} aria-hidden /> Start again</button>
          </>
        )}
      </div>
    </div>
  );
}
