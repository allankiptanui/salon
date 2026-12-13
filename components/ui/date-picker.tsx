'use client';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DOW_SHORT, monthGrid, monthLabel, monthOf, shiftMonth } from '@/lib/salon/calendar';

// Compact cream-and-gold calendar for the public appointment form.
export function DatePicker({ value, min, max, onChange }: { value: string; min: string; max: string; onChange: (d: string) => void }) {
  const [ym, setYm] = useState(monthOf(value));
  const cells = monthGrid(ym);
  const canPrev = monthOf(min) < ym;
  const canNext = monthOf(max) > ym;
  return (
    <div className="rounded-xl border border-[#e4d9c5] bg-white p-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#62685d] transition hover:bg-[#f6efdf] disabled:opacity-30" disabled={!canPrev} onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Previous month"><ChevronLeft size={18}/></button>
        <p className="font-display text-base font-semibold text-[#24382a]" aria-live="polite">{monthLabel(ym)}</p>
        <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#62685d] transition hover:bg-[#f6efdf] disabled:opacity-30" disabled={!canNext} onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Next month"><ChevronRight size={18}/></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-semibold uppercase tracking-wide text-[#8b877a]">{DOW_SHORT.map((day) => <span key={day} className="py-1">{day}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          const disabled = cell.date < min || cell.date > max;
          const selected = cell.date === value;
          return (
            <button key={cell.date} type="button" disabled={disabled} aria-pressed={selected} aria-label={new Date(cell.date + 'T12:00:00Z').toLocaleDateString('en-KE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })}
              onClick={() => onChange(cell.date)}
              className={'flex aspect-square min-h-8 items-center justify-center rounded-full text-xs transition ' + (selected ? 'bg-[#07502a] font-bold text-white shadow-sm' : cell.inMonth ? 'text-[#3c493d] hover:bg-[#f5eddd]' : 'text-[#c2bcad] hover:bg-[#faf6ec]') + (disabled ? ' pointer-events-none opacity-30' : '')}>
              {Number(cell.date.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
