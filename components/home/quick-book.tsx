'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { BOOK_HREF, PICK_KEY } from '@/lib/site-const';
import { duration, kes } from '@/lib/salon/format';
import type { PublicService } from '@/lib/site';

export function rememberService(id: string) {
  try { sessionStorage.setItem(PICK_KEY, id); } catch {}
}

export function QuickBook({ services }: { services: PublicService[] }) {
  const router = useRouter();
  const [id, setId] = useState(services[0].id);
  return (
    <form className="mt-8 flex max-w-lg flex-col gap-2 rounded-3xl border border-line bg-card p-2 shadow-lifted sm:flex-row sm:rounded-full"
      onSubmit={(e) => { e.preventDefault(); rememberService(id); router.push(BOOK_HREF); }}>
      <label htmlFor="quick-service" className="sr-only">Service</label>
      <select id="quick-service" value={id} onChange={(e) => setId(e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-full bg-transparent px-4 text-sm">
        {services.map((s) => <option key={s.id} value={s.id} className="bg-card text-fg">{s.name} · {kes(s.price)} · {duration(s.durationMin)}</option>)}
      </select>
      <button type="submit" className="btn min-h-12 px-6">Book it <ArrowRight size={16} aria-hidden /></button>
    </form>
  );
}
