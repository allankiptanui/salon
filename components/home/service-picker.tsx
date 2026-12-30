'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Check, Clock } from 'lucide-react';
import { duration, kes } from '@/lib/salon/format';
import { BOOK_HREF } from '@/lib/site-const';
import type { PublicService } from '@/lib/site';

export function ServicePicker({ services }: { services: PublicService[] }) {
  const prices = services.map((s) => s.price);
  const min = Math.min(...prices), max = Math.max(...prices);
  const [budget, setBudget] = useState(max);
  const [id, setId] = useState(services[0].id);
  const shown = services.filter((s) => s.price <= budget);
  const chosen = shown.find((s) => s.id === id) ?? shown[0];
  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
      <div>
        {max > min && (
          <label className="mb-5 block text-sm font-medium">Budget: up to {kes(budget)}
            <input type="range" min={min} max={max} step="any" value={budget} onChange={(e) => setBudget(Number(e.target.value) >= max - 1 ? max : Math.max(min, Math.round(Number(e.target.value))))} className="mt-2 block h-11 w-full accent-brand" />
          </label>
        )}
        <p className="sr-only" role="status">{shown.length} services shown</p>
        <fieldset className="grid max-h-[26rem] gap-3 overflow-y-auto p-1 sm:grid-cols-2">
          <legend className="sr-only">Choose a service</legend>
          {shown.map((s) => (
            <label key={s.id} className="card card-hover flex cursor-pointer items-center justify-between gap-3 !p-4 has-[:checked]:border-brand has-[:checked]:bg-champagne has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand">
              <input type="radio" name="service" className="sr-only" checked={chosen.id === s.id} onChange={() => setId(s.id)} />
              <span><span className="block font-medium">{s.name}</span><span className="text-sm text-muted">{kes(s.price)}</span></span>
              {chosen.id === s.id && <Check size={18} aria-hidden className="shrink-0 text-brand" />}
            </label>
          ))}
        </fieldset>
      </div>
      <div key={chosen.id} aria-live="polite" className="card animate-pop self-start !p-7">
        <p className="eyebrow">Your pick</p>
        <h3 className="mt-2 text-3xl font-semibold">{chosen.name}</h3>
        {chosen.description && <p className="mt-3 text-sm text-muted">{chosen.description}</p>}
        <p className="mt-5 flex items-center gap-2 text-sm text-muted"><Clock size={16} aria-hidden />{duration(chosen.durationMin)}</p>
        <p className="mt-2 font-display text-4xl font-semibold text-brand">{kes(chosen.price)}</p>
        <p className="help">Listed price. Your final price is shown before you confirm.</p>
        <Link href={BOOK_HREF} className="btn mt-5 w-full">Book an appointment</Link>
      </div>
    </div>
  );
}
