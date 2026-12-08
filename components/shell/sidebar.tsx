'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Menu, X, PanelLeftClose, PanelLeftOpen, ChevronDown } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { Dialog } from '@/components/ui/dialog';
import { NavGlyph } from './icons';
import { isActive, type NavItem, type NavSection } from '@/lib/nav';

const SECTION_ORDER: NavSection[] = ['Overview', 'Appointments', 'Daily operations', 'Customer experience', 'Finance', 'People', 'My work', 'Performance', 'Insights', 'Your salon', 'Business setup', 'Account'];

function Links({ role, items, unread, collapsed, onNavigate }: { role: string; items: NavItem[]; unread: number; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const grouped = SECTION_ORDER.map((section) => ({ section, items: items.filter((navItem) => (navItem.section ?? 'Account') === section) })).filter((group) => group.items.length > 0);
  const activeSection = items.find((navItem) => isActive(pathname, role, navItem))?.section;
  const [expandedSections, setExpandedSections] = useState<NavSection[]>(() => activeSection ? [activeSection] : ['Overview']);

  useEffect(() => {
    setExpandedSections(activeSection ? [activeSection] : []);
  }, [activeSection]);

  function toggleSection(section: NavSection) {
    setExpandedSections(current => current.includes(section) ? current.filter(value => value !== section) : [...current, section]);
  }

  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-3">
      {grouped.map(({ section, items: sectionItems }) => {
        const expanded = expandedSections.includes(section);
        return (
          <section key={section} className="mb-1">
            <button type="button" onClick={() => toggleSection(section)} aria-expanded={expanded}
              title={collapsed ? section : undefined}
              className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-muted/75 hover:bg-champagne/50 focus-visible:outline-2 focus-visible:outline-brand ${collapsed ? 'justify-center px-1' : ''}`}>
              <span className={collapsed ? 'sr-only' : ''}>{section}</span>
              <ChevronDown size={14} aria-hidden className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
            {expanded && <div className="mt-1 flex flex-col gap-1">
              {sectionItems.map((it) => {
                const active = isActive(pathname, role, it);
                return (
                  <Link key={it.path} href={`/app/${role}${it.path}`} onClick={onNavigate} title={collapsed ? it.label : undefined} aria-current={active ? 'page' : undefined}
                    className={`group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${collapsed ? 'justify-center' : ''} ${active ? 'bg-champagne font-medium text-fg shadow-sm' : 'text-muted hover:bg-champagne/60 hover:text-fg'}`}>
                    {active && <span aria-hidden className="absolute left-0 top-2.5 h-6 w-0.5 rounded-full bg-brand" />}
                    <NavGlyph name={it.icon} /><span className={collapsed ? 'sr-only' : ''}>{it.label}</span>
                    {it.path === '/notifications' && unread > 0 && <span className={`rounded-full bg-brand px-1.5 text-[10px] font-semibold text-brand-fg ${collapsed ? 'absolute right-1.5 top-1.5' : 'ml-auto'}`}>{unread > 99 ? '99+' : unread}<span className="sr-only"> unread</span></span>}
                  </Link>
                );
              })}
            </div>}
          </section>
        );
      })}
    </nav>
  );
}

// Desktop: fixed rail (collapsible, remembered per browser).
export function Sidebar({ role, items, unread, name }: { role: string; items: NavItem[]; unread: number; name: string }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem('sidebar') === '1'); } catch {} }, []);
  function toggle() {
    setCollapsed((c) => { try { localStorage.setItem('sidebar', c ? '0' : '1'); } catch {} return !c; });
  }
  return (
    <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-card/60 transition-[width] duration-200 lg:flex ${collapsed ? 'w-[72px]' : 'w-64'}`}>
      <div className={`flex h-16 items-center ${collapsed ? 'justify-center' : 'px-5'}`}>
        <Link href={`/app/${role}`} aria-label="Lilland Salon home"><Logo compact={collapsed} /></Link>
      </div>
      <div className="flex-1 overflow-y-auto py-2"><Links role={role} items={items} unread={unread} collapsed={collapsed} /></div>
      <div className="border-t border-line p-3">
        <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-xs text-muted hover:bg-champagne/60 hover:text-fg">
          {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <><PanelLeftClose size={18} aria-hidden /> Collapse</>}
        </button>
        {!collapsed && <p className="mt-2 truncate px-3 text-xs text-muted">{name} · {role}</p>}
      </div>
    </aside>
  );
}

// Mobile / tablet: hamburger opens a drawer (native dialog: focus trap, Esc, backdrop).
export function MobileMenu({ role, items, unread, name }: { role: string; items: NavItem[]; unread: number; name: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const titleId = useId();
  useEffect(() => { setOpen(false); }, [pathname]);
  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-haspopup="dialog"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card"><Menu size={20} aria-hidden /></button>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy={titleId} variant="drawer">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
          <span id={titleId} className="sr-only">Menu</span>
          <Logo />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne"><X size={20} aria-hidden /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3">
          <Links role={role} items={items} unread={unread} collapsed={false} onNavigate={() => setOpen(false)} />
        </div>
        <div className="shrink-0 border-t border-line px-6 py-4">
          <p className="truncate text-xs text-muted">{name} · {role}</p>
        </div>
      </Dialog>
    </div>
  );
}
