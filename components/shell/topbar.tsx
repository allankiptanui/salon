'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, ChevronRight, LogOut, User } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';
import { crumbs, type NavItem } from '@/lib/nav';
import { CommandMenu } from './command-menu';

export function Topbar({ role, items, unread, name, email, menuButton }: { role: string; items: NavItem[]; unread: number; name: string; email: string; menuButton: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trail = crumbs(pathname, role, items);
  const initials = (name || email).split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  async function signOut() { await createClient().auth.signOut(); router.replace('/'); router.refresh(); }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur sm:px-6">
      {menuButton}
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1.5 truncate text-sm">
          {trail.map((c, i) => (
            <li key={i} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight size={14} aria-hidden className="shrink-0 text-muted" />}
              {c.href ? <Link href={c.href} className="truncate text-muted hover:text-fg">{c.label}</Link>
                : <span aria-current="page" className="truncate font-medium">{c.label}</span>}
            </li>
          ))}
        </ol>
      </nav>

      <CommandMenu role={role} items={items} />

      <Link href={`/app/${role}/notifications`} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-champagne">
        <Bell size={19} aria-hidden />
        {unread > 0 && <span aria-hidden className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-bg" />}
      </Link>

      <div ref={wrap} className="relative">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
          className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3 text-sm hover:border-gold/60">
          <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-champagne text-xs font-semibold text-brand">{initials || '?'}</span>
          <span className="hidden max-w-[10rem] truncate sm:inline">{name || email}</span>
          <ChevronDown size={14} aria-hidden className={`transition ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div role="menu" className="absolute right-0 mt-2 w-60 animate-pop rounded-2xl border border-line bg-card p-1.5 shadow-lifted">
            <div className="px-3 py-2"><p className="truncate text-sm font-medium">{name || 'Signed in'}</p><p className="truncate text-xs text-muted">{email}</p>
              <span className="badge mt-2 bg-champagne text-brand">{role}</span></div>
            <hr className="my-1 border-line" />
            <Link role="menuitem" href={`/app/${role}/profile`} className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-sm hover:bg-champagne"><User size={16} aria-hidden /> Profile</Link>
            <Link role="menuitem" href={`/app/${role}/profile#accessibility`} className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-sm hover:bg-champagne">Accessibility &amp; display</Link>
            <button role="menuitem" type="button" onClick={signOut} className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm hover:bg-champagne"><LogOut size={16} aria-hidden /> Sign out</button>
          </div>
        )}
      </div>
    </header>
  );
}
