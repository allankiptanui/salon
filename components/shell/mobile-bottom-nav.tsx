'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavGlyph } from './icons';
import { isActive, type NavItem } from '@/lib/nav';

const PRIMARY_PATHS: Record<string, string[]> = {
  customer: ['', '/book', '/appointments', '/profile'],
  staff: ['', '/schedule', '/bookings', '/workforce'],
  receptionist: ['', '/arrivals', '/walk-ins', '/cash'],
  manager: ['', '/calendar', '/bookings', '/settings'],
  admin: ['', '/approvals', '/users', '/settings']
};

export function MobileBottomNav({ role, items }: { role: string; items: NavItem[] }) {
  const pathname = usePathname();
  const preferred = PRIMARY_PATHS[role] ?? ['', '/calendar', '/bookings', '/profile'];
  const links = preferred.map(path => items.find(item => item.path === path)).filter((item): item is NavItem => Boolean(item));
  return (
    <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-card/95 px-2 pb-[max(env(safe-area-inset-bottom),0.35rem)] pt-1.5 shadow-[0_-8px_24px_rgba(28,25,23,0.06)] backdrop-blur lg:hidden">
      {links.map(item => {
        const active = isActive(pathname, role, item);
        return <Link key={item.path} href={`/app/${role}${item.path}`} aria-current={active ? 'page' : undefined}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] ${active ? 'font-semibold text-brand' : 'text-muted hover:bg-champagne/50'}`}>
          <NavGlyph name={item.icon} /><span className="max-w-full truncate">{item.label}</span>
        </Link>;
      })}
    </nav>
  );
}
