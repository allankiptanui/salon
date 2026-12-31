'use client';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { DatePicker } from '@/components/ui/date-picker';
import { addDays } from '@/lib/salon/dates';

const part = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', ...o });

// Swipeable days, with the full month one tap away.
export function DayStrip({ value, min, max, onChange }: { value: string; min: string; max: string; onChange: (d: string) => void }) {
  const [month, setMonth] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const days: string[] = [];
  for (let d = min; d <= max; d = addDays(d, 1)) days.push(d);
  useEffect(() => {
    const el = rail.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && rail.current) rail.current.scrollTo({ left: el.offsetLeft - rail.current.clientWidth / 2 + el.clientWidth / 2 });
  }, [value]);
  return (
    <div className="min-w-0">
      <div ref={rail} role="group" aria-label="Choose a day" className="relative flex snap-x gap-2 overflow-x-auto scroll-smooth px-1 pb-3 pt-1">
        {days.map((d) => (
          <button key={d} type="button" aria-pressed={d === value} aria-label={part(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => onChange(d)}
            className="flex h-20 w-16 shrink-0 snap-start flex-col items-center justify-center rounded-2xl border border-line bg-card transition duration-200 hover:-translate-y-1 hover:border-brand aria-pressed:-translate-y-1 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-ink-fg">
            <span className="text-[11px] uppercase">{part(d, { weekday: 'short' })}</span>
            <span className="font-display text-2xl font-semibold">{Number(d.slice(8))}</span>
            <span className="text-[11px]">{part(d, { month: 'short' })}</span>
          </button>
        ))}
      </div>
      <button type="button" aria-expanded={month} onClick={() => setMonth(!month)} className="link inline-flex items-center gap-1.5 text-sm"><CalendarDays size={14} aria-hidden />{month ? 'Hide month' : 'Show full month'}</button>
      {month && <div className="mt-3 max-w-sm animate-pop"><DatePicker value={value} min={min} max={max} onChange={onChange} /></div>}
    </div>
  );
}
