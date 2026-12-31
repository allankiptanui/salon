'use client';
import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, Scissors, Search, Sparkles } from 'lucide-react';

const STEPS = [
  { icon: Search, title: 'Discover', text: 'Browse the salon menu or find an independent stylist in the marketplace.' },
  { icon: CalendarCheck, title: 'Pick a time', text: 'Choose from the times that are actually free.' },
  { icon: Scissors, title: 'Sit back', text: 'Arrive and let your stylist do the work.' },
  { icon: Sparkles, title: 'Walk out glowing', text: 'Come back to your bookings whenever you want another.' }
];

// The picture on the left follows whichever step is in the middle of the screen.
export function Journey() {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
    }, { rootMargin: '-45% 0px -45% 0px' });
    list.current?.querySelectorAll('li').forEach((li) => io.observe(li));
    return () => io.disconnect();
  }, []);
  const Icon = STEPS[active].icon;
  return (
    <div className="grid gap-10 md:grid-cols-2">
      <div aria-hidden className="hidden md:block">
        <div className="sticky top-28 flex aspect-square items-center justify-center rounded-t-[999px] rounded-b-3xl border border-line bg-champagne">
          <span className="absolute inset-12 rounded-full border border-gold/50 transition-transform duration-700" style={{ transform: `rotate(${active * 90}deg) scale(${1 - active * 0.04})` }}><span className="absolute -top-2 left-1/2 h-4 w-4 rounded-full bg-brand" /></span>
          <span key={active} className="animate-pop flex h-32 w-32 items-center justify-center rounded-full bg-card text-brand shadow-lifted"><Icon size={52} /></span>
        </div>
      </div>
      <ol ref={list}>
        {STEPS.map(({ icon: I, title, text }, i) => (
          <li key={title} data-i={i} className={`flex gap-4 border-l-2 py-10 pl-6 transition-colors md:min-h-64 md:items-center ${active === i ? 'border-brand' : 'border-line'}`}>
            <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-champagne text-brand md:hidden"><I size={20} /></span>
            <div><h3 className="text-3xl font-semibold">{title}</h3><p className="mt-2 max-w-sm text-muted">{text}</p></div>
          </li>
        ))}
      </ol>
    </div>
  );
}
