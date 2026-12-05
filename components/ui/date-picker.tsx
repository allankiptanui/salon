'use client';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DOW_SHORT, monthGrid, monthLabel, monthOf, shiftMonth } from '@/lib/salon/calendar';

// Month calendar for choosing a day. Days outside [min, max] are disabled. Fully keyboard and screen-reader friendly (real buttons).
export function DatePicker({ value, min, max, onChange }: { value: string; min: string; max: string; onChange: (d: string) => void }) {
  const [ym, setYm] = useState(monthOf(value));
  const cells = monthGrid(ym);
  const canPrev = monthOf(min) < ym, canNext = monthOf(max) > ym;
  return (
    <div className="card !p-4">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne disabled:opacity-30" disabled={!canPrev} onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Previous month"><ChevronLeft size={18} aria-hidden /></button>
        <p className="font-display text-xl font-semibold" aria-live="polite">{monthLabel(ym)}</p>
        <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne disabled:opacity-30" disabled={!canNext} onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Next month"><ChevronRight size={18} aria-hidden /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-wider text-muted">{DOW_SHORT.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((c) => {
          const off = c.date < min || c.date > max;
          const sel = c.date === value;
          return (
            <button key={c.date} type="button" disabled={off} aria-pressed={sel} aria-label={new Date(`${c.date}T12:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })}
              onClick={() => onChange(c.date)}
              className={`flex aspect-square min-h-10 items-center justify-center rounded-full text-sm transition ${sel ? 'bg-ink font-medium text-ink-fg' : c.inMonth ? 'hover:bg-champagne' : 'text-muted/50 hover:bg-champagne/50'} ${off ? 'pointer-events-none opacity-30' : ''}`}>
              {Number(c.date.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
