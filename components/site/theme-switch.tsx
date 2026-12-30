'use client';
import { useEffect, useState } from 'react';
import { Contrast, Moon, Sun } from 'lucide-react';

// Device-only display preference: no personal data, nothing sent to a server.
const KEY = 'lilland:display-preferences:public';

export function ThemeSwitch() {
  const [dark, setDark] = useState(false);
  const [high, setHigh] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    setDark(root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    setHigh(root.dataset.contrast === 'high');
  }, []);
  function apply(nextDark: boolean, nextHigh: boolean) {
    const root = document.documentElement;
    const theme = nextDark ? 'dark' : 'light';
    const contrast = nextHigh ? 'high' : 'normal';
    root.dataset.theme = theme; root.dataset.contrast = contrast;
    setDark(nextDark); setHigh(nextHigh);
    try { localStorage.setItem(KEY, JSON.stringify({ theme, contrast })); } catch {}
  }
  const cls = 'inline-flex h-10 w-10 items-center justify-center rounded-full border border-line transition hover:bg-champagne aria-pressed:bg-ink aria-pressed:text-ink-fg';
  return (
    <div className="flex gap-1">
      <button type="button" className={cls} onClick={() => apply(!dark, high)} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>{dark ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}</button>
      <button type="button" className={cls} onClick={() => apply(dark, !high)} aria-label="High contrast" aria-pressed={high}><Contrast size={17} aria-hidden /></button>
    </div>
  );
}
