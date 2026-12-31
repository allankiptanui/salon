'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';

// Device-only display preference: no personal data, nothing sent to a server.
const KEY = 'lilland:display-preferences:public';
const PALETTES = [
  ['ivory', 'Ivory & Gold', '#80612e', '#f1e8d6'],
  ['noir', 'Noir', '#3f3fbf', '#e8e8eb'],
  ['blush', 'Blush', '#a33654', '#fae4e0'],
  ['emerald', 'Emerald', '#0e6b4d', '#dceee5']
] as const;

export function ThemeSwitch() {
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState('ivory');
  const [dark, setDark] = useState(false);
  const [high, setHigh] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    setPalette(root.dataset.palette || 'ivory');
    setDark(root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    setHigh(root.dataset.contrast === 'high');
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    addEventListener('pointerdown', outside); addEventListener('keydown', escape);
    return () => { removeEventListener('pointerdown', outside); removeEventListener('keydown', escape); };
  }, [open]);

  function apply(change: { palette?: string; dark?: boolean; high?: boolean }) {
    const next = { palette, dark, high, ...change };
    const root = document.documentElement;
    const set = () => {
      root.dataset.palette = next.palette;
      if ('dark' in change) root.dataset.theme = next.dark ? 'dark' : 'light';
      root.dataset.contrast = next.high ? 'high' : 'normal';
    };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.reducedMotion === 'true';
    if (document.startViewTransition && !still) document.startViewTransition(set); else set();
    setPalette(next.palette); setDark(next.dark); setHigh(next.high);
    try { localStorage.setItem(KEY, JSON.stringify({ palette: next.palette, theme: root.dataset.theme ?? (next.dark ? 'dark' : 'light'), contrast: next.high ? 'high' : 'normal' })); } catch {}
  }

  const toggle = (label: string, on: boolean, click: () => void) => (
    <button type="button" aria-pressed={on} onClick={click} className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-sm hover:bg-champagne">
      {label}<span aria-hidden className={`flex h-6 w-10 items-center rounded-full p-0.5 transition ${on ? 'bg-brand' : 'bg-fg/20'}`}><span className={`h-5 w-5 rounded-full bg-card transition ${on ? 'translate-x-4' : ''}`} /></span>
    </button>
  );

  return (
    <div ref={box} className="relative">
      <button ref={trigger} type="button" aria-label="Choose theme" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line transition hover:bg-champagne"><Palette size={17} aria-hidden /></button>
      {open && (
        <div role="group" aria-label="Theme" className="animate-pop fixed right-3 top-16 z-50 w-64 rounded-2xl border border-line bg-card p-2 shadow-lifted sm:absolute sm:right-0 sm:top-12">
          {PALETTES.map(([id, label, a, b]) => (
            <button key={id} type="button" aria-pressed={palette === id} onClick={() => apply({ palette: id })} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm hover:bg-champagne">
              <span aria-hidden className="h-6 w-6 rounded-full border border-line" style={{ background: `linear-gradient(135deg, ${a} 50%, ${b} 50%)` }} />
              <span className="flex-1 text-left">{label}</span>{palette === id && <Check size={16} aria-hidden />}
            </button>
          ))}
          <div className="mt-2 border-t border-line pt-2">
            {toggle('Dark mode', dark, () => apply({ dark: !dark }))}
            {toggle('High contrast', high, () => apply({ high: !high }))}
          </div>
        </div>
      )}
    </div>
  );
}
