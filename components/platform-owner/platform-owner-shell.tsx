'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { LayoutDashboard, Users, CreditCard, SlidersHorizontal, ShieldCheck, Menu, X, LockKeyhole } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { Dialog } from '@/components/ui/dialog';

const links = [
  { href: '/platform-owner', label: 'Overview', description: 'Platform visibility', Icon: LayoutDashboard },
  { href: '/platform-owner/accounts', label: 'Global accounts', description: 'Access and identity', Icon: Users },
  { href: '/platform-owner/subscriptions', label: 'Subscriptions', description: 'Plans and catalogue', Icon: CreditCard },
  { href: '/platform-owner/capabilities', label: 'Capabilities', description: 'Grants and feature policy', Icon: SlidersHorizontal },
  { href: '/platform-owner/security-audit', label: 'Security audit', description: 'Privileged event history', Icon: ShieldCheck }
];

function OwnerLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Platform Owner navigation" className="space-y-1 px-3">
      {links.map(({ href, label, description, Icon }) => {
        const active = href === '/platform-owner' ? pathname === href : pathname === href || pathname.startsWith(href + '/');
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
            className={'group flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand '
              + (active ? 'bg-[#D8C49B] text-[#172B2A] shadow-sm' : 'text-white/75 hover:bg-white/10 hover:text-white')}>
            <Icon size={18} strokeWidth={1.8} aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-white/55">{description}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function PlatformOwnerShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const titleId = useId();

  useEffect(() => { setOpen(false); }, [pathname]);

  return (
    <div className="min-h-dvh bg-bg text-fg lg:flex" data-portal-role="platform-owner">
      <a href="#platform-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-ink focus:px-4 focus:py-3 focus:text-ink-fg">
        Skip to main content
      </a>

      <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col border-r border-white/10 bg-[#172B2A] text-white shadow-xl lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
          <Link href="/platform-owner" aria-label="Platform Owner home"><Logo /></Link>
        </div>
        <div className="px-5 py-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55">Restricted workspace</p>
          <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck size={16} className="text-ok" aria-hidden /> Platform Owner
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
          <OwnerLinks />
        </div>
        <div className="border-t border-white/10 px-5 py-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ok">
            <LockKeyhole size={14} aria-hidden /> AAL2-gated routes
          </div>
          <p className="mt-1 text-xs leading-relaxed text-white/60">Privileged actions are verified on the server.</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/10 bg-[#172B2A] px-4 text-white shadow-sm lg:hidden">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open Platform Owner navigation" aria-haspopup="dialog"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white">
            <Menu size={19} aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">Platform Owner</p>
            <p className="text-xs text-white/60">Restricted control plane</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white">
            <LockKeyhole size={12} aria-hidden /> AAL2
          </span>
        </header>
        <div id="platform-main" tabIndex={-1} className="min-w-0">
          {children}
        </div>
      </div>

      <div className="lg:hidden">
        <Dialog open={open} onClose={() => setOpen(false)} labelledBy={titleId} variant="drawer">
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
            <span id={titleId} className="sr-only">Platform Owner navigation</span>
            <Logo />
            <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne">
              <X size={19} aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-4">
            <OwnerLinks onNavigate={() => setOpen(false)} />
          </div>
          <div className="shrink-0 border-t border-line px-5 py-4 text-xs text-muted">
            Privileged pages require an authenticated AAL2 Platform Owner session.
          </div>
        </Dialog>
      </div>
    </div>
  );
}
