'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Command, Search, X } from 'lucide-react';
import type { NavItem } from '@/lib/nav';
import { Dialog } from '@/components/ui/dialog';

export function CommandMenu({ role, items }: { role: string; items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter((item) =>
      !term || (item.label + ' ' + (item.section ?? '')).toLowerCase().includes(term)
    ).slice(0, 12);
  }, [items, query]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        aria-label="Search workspace pages (Control or Command K)"
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-card text-sm text-muted hover:border-gold/60 hover:text-fg sm:w-auto sm:px-3">
        <Search size={16} aria-hidden />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[10px] md:inline">Ctrl K</kbd>
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} labelledBy={titleId} describedBy={descriptionId} variant="full">
        <section className="mx-auto w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-lifted">
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Command size={18} className="shrink-0 text-muted" aria-hidden />
            <h2 id={titleId} className="sr-only">Search workspace</h2>
            <label className="sr-only" htmlFor="workspace-command-search">Search pages and sections</label>
            <input id="workspace-command-search" ref={inputRef} value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search pages and sections…"
              className="h-14 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none"
              aria-describedby={descriptionId} autoComplete="off" />
            <button type="button" onClick={() => setOpen(false)} aria-label="Close search"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-champagne">
              <X size={17} aria-hidden />
            </button>
          </div>
          <p id={descriptionId} className="sr-only">Filter available workspace destinations. Use Tab to move through results and Enter to open a page. Press Escape to close.</p>
          <nav aria-label="Search results" aria-live="polite" className="max-h-[55dvh] overflow-y-auto overscroll-contain p-2">
            {results.length ? results.map((item) => (
              <Link key={item.path} href={'/app/' + role + item.path} onClick={() => setOpen(false)}
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm hover:bg-champagne focus-visible:bg-champagne focus-visible:outline-2 focus-visible:outline-brand">
                <span className="font-medium">{item.label}</span>
                <span className="shrink-0 text-xs text-muted">{item.section ?? 'Workspace'}</span>
              </Link>
            )) : <p className="px-3 py-8 text-center text-sm text-muted">No matching pages. Try another search.</p>}
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-[11px] text-muted">
            <span>{results.length} destinations</span><span>Tab to navigate · Esc to close</span>
          </div>
        </section>
      </Dialog>
    </>
  );
}
