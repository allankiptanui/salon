'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search, X } from 'lucide-react';
import type { NavItem } from '@/lib/nav';

export function CommandMenu({ role, items }: { role: string; items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setOpen(value => !value);
      }
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  useEffect(() => {
    if (open) { setQuery(''); requestAnimationFrame(() => inputRef.current?.focus()); }
  }, [open]);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter(item => !term || `${item.label} ${item.section ?? ''}`.toLowerCase().includes(term)).slice(0, 12);
  }, [items, query]);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="Search pages and actions (Control K)"
      className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-card px-3 text-sm text-muted hover:border-gold/60 hover:text-fg">
      <Search size={16} aria-hidden /><span className="hidden md:inline">Search</span><kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[10px] md:inline">Ctrl K</kbd>
    </button>
    {open && <div className="fixed inset-0 z-[100] flex items-start justify-center bg-ink/40 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-label="Search workspace" className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-lifted">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Command size={18} className="text-muted" aria-hidden />
          <input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search pages, tools and sections…" className="h-14 min-w-0 flex-1 bg-transparent text-sm outline-none" aria-label="Search workspace pages" />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="rounded-lg p-2 text-muted hover:bg-champagne"><X size={17}/></button>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length ? results.map(item => <Link key={item.path} href={`/app/${role}${item.path}`} onClick={() => setOpen(false)} className="flex min-h-12 items-center justify-between rounded-xl px-3 text-sm hover:bg-champagne focus:bg-champagne focus:outline-none">
            <span className="font-medium">{item.label}</span><span className="text-xs text-muted">{item.section ?? 'Workspace'}</span>
          </Link>) : <p className="px-3 py-8 text-center text-sm text-muted">No matching pages. Try another search.</p>}
        </div>
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[11px] text-muted"><span>Navigate directly to a workspace page</span><span>Esc to close</span></div>
      </section>
    </div>}
  </>;
}
