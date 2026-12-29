'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Menu, X, PanelLeftClose, PanelLeftOpen, ShieldCheck, ChevronDown } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { Dialog } from '@/components/ui/dialog';
import { NavGlyph } from './icons';
import { isActive, type NavItem, type NavSection } from '@/lib/nav';

const SECTION_ORDER: NavSection[] = [
  'Overview', 'Appointments', 'Daily operations', 'Customer experience', 'Finance',
  'People', 'My work', 'Performance', 'Insights', 'Your salon', 'Business setup', 'Account'
];

function Links({ role, items, unread, collapsed, onNavigate }: {
  role: string; items: NavItem[]; unread: number; collapsed: boolean; onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const id = useId();
  const grouped = SECTION_ORDER
    .map((section) => ({ section, items: items.filter((item) => (item.section ?? 'Account') === section) }))
    .filter((group) => group.items.length > 0);
  const activeSection = items.find((item) => isActive(pathname, role, item))?.section;
  const [expandedSections, setExpandedSections] = useState<NavSection[]>(() => activeSection ? [activeSection] : ['Overview']);

  useEffect(() => {
    setExpandedSections(activeSection ? [activeSection] : ['Overview']);
  }, [activeSection]);

  function toggleSection(section: NavSection) {
    setExpandedSections((current) => current.includes(section)
      ? current.filter((value) => value !== section)
      : [...current, section]);
  }

  function renderItem(item: NavItem) {
    const active = isActive(pathname, role, item);
    const badgeCount = item.path === '/notifications' ? unread : (item.badgeCount ?? 0);
    return (
      <Link key={item.path} href={'/app/' + role + item.path} onClick={onNavigate}
        title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={'group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand '
          + (collapsed ? 'justify-center ' : '')
          + (active ? 'bg-champagne font-medium text-fg shadow-sm' : 'text-muted hover:bg-champagne/60 hover:text-fg')}>
        {active && <span aria-hidden className="absolute left-0 top-2.5 h-6 w-0.5 rounded-full bg-brand" />}
        <NavGlyph name={item.icon} />
        <span className={collapsed ? 'sr-only' : 'min-w-0 truncate'}>{item.label}</span>
        {badgeCount > 0 && (
          <span className={'rounded-full bg-brand px-1.5 text-[10px] font-semibold text-brand-fg '
            + (collapsed ? 'absolute right-1 top-1' : 'ml-auto')}>
            {badgeCount > 99 ? '99+' : badgeCount}<span className="sr-only"> outstanding</span>
          </span>
        )}
      </Link>
    );
  }

  if (collapsed) {
    return <nav aria-label="Main" className="flex flex-col gap-1 px-3">{items.map(renderItem)}</nav>;
  }

  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-3">
      {grouped.map(({ section, items: sectionItems }, index) => {
        const expanded = expandedSections.includes(section);
        const groupId = id + '-' + index;
        return (
          <section key={section} className="mb-1">
            <button type="button" onClick={() => toggleSection(section)} aria-expanded={expanded}
              aria-controls={groupId}
              className="flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-muted hover:bg-champagne/50 focus-visible:outline-2 focus-visible:outline-brand">
              <span>{section}</span>
              <ChevronDown size={14} aria-hidden className={'transition-transform motion-reduce:transition-none ' + (expanded ? 'rotate-180' : '')} />
            </button>
            {expanded && <div id={groupId} className="mt-1 flex flex-col gap-1">{sectionItems.map(renderItem)}</div>}
          </section>
        );
      })}
    </nav>
  );
}

function OwnerLink({ ownerAccess, collapsed = false, onNavigate }: {
  ownerAccess: boolean; collapsed?: boolean; onNavigate?: () => void;
}) {
  const pathname = usePathname();
  if (!ownerAccess) return null;
  const active = pathname === '/platform-owner' || pathname.startsWith('/platform-owner/');
  return (
    <nav aria-label="Platform administration" className="border-t border-line px-3 py-2">
      <Link href="/platform-owner" onClick={onNavigate} title={collapsed ? 'Platform Owner' : undefined}
        aria-current={active ? 'page' : undefined}
        className={'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand '
          + (collapsed ? 'justify-center ' : '')
          + (active ? 'bg-champagne font-medium text-fg' : 'text-muted hover:bg-champagne/60 hover:text-fg')}>
        <ShieldCheck size={18} aria-hidden />
        <span className={collapsed ? 'sr-only' : ''}>Platform Owner</span>
      </Link>
    </nav>
  );
}

export function Sidebar({ role, items, unread, name, ownerAccess = false }: {
  role: string; items: NavItem[]; unread: number; name: string; ownerAccess?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try { setCollapsed(localStorage.getItem('sidebar') === '1'); } catch { /* storage may be unavailable */ }
  }, []);

  function toggle() {
    setCollapsed((current) => {
      try { localStorage.setItem('sidebar', current ? '0' : '1'); } catch { /* storage may be unavailable */ }
      return !current;
    });
  }

  return (
    <aside className={'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-card/80 transition-[width] duration-200 motion-reduce:transition-none lg:flex '
      + (collapsed ? 'w-[72px]' : 'w-64')}>
      <div className={'flex h-16 shrink-0 items-center ' + (collapsed ? 'justify-center' : 'px-5')}>
        <Link href={'/app/' + role} aria-label="Lilland Salon home"><Logo compact={collapsed} /></Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
        <Links role={role} items={items} unread={unread} collapsed={collapsed} />
        <OwnerLink ownerAccess={ownerAccess} collapsed={collapsed} />
      </div>
      <div className="shrink-0 border-t border-line p-3">
        <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-xs text-muted hover:bg-champagne/60 hover:text-fg focus-visible:outline-2 focus-visible:outline-brand">
          {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <><PanelLeftClose size={18} aria-hidden /> Collapse sidebar</>}
        </button>
        {!collapsed && <p className="mt-2 truncate px-3 text-xs text-muted">{name} · {role}</p>}
      </div>
    </aside>
  );
}

export function MobileMenu({ role, items, unread, name, ownerAccess = false }: {
  role: string; items: NavItem[]; unread: number; name: string; ownerAccess?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const titleId = useId();

  useEffect(() => { setOpen(false); }, [pathname]);

  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="Open navigation menu" aria-haspopup="dialog"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card hover:bg-champagne focus-visible:outline-2 focus-visible:outline-brand">
        <Menu size={20} aria-hidden />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy={titleId} variant="drawer">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
          <span id={titleId} className="sr-only">Main navigation</span>
          <Logo />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne focus-visible:outline-2 focus-visible:outline-brand">
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3">
          <Links role={role} items={items} unread={unread} collapsed={false} onNavigate={() => setOpen(false)} />
          <OwnerLink ownerAccess={ownerAccess} onNavigate={() => setOpen(false)} />
        </div>
        <div className="shrink-0 border-t border-line px-6 py-4">
          <p className="truncate text-xs text-muted">{name} · {role}</p>
        </div>
      </Dialog>
    </div>
  );
}
