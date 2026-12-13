'use client';
import type { NavItem } from '@/lib/nav';
import { MobileMenu, Sidebar } from './sidebar';
import { Topbar } from './topbar';
import { WorkspacePreferenceHydrator } from '@/components/workspace-preference-hydrator';
import { MobileBottomNav } from './mobile-bottom-nav';

export function Shell({ role, userId, items, unread, name, email, children }: { role: string; userId: string; items: NavItem[]; unread: number; name: string; email: string; children: React.ReactNode }) {
  const label = name || email;
  return (
    <div className="flex min-h-dvh" data-portal-role={role}>
      <WorkspacePreferenceHydrator userId={userId} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-ink-fg">Skip to content</a>
      <Sidebar role={role} items={items} unread={unread} name={label} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar role={role} items={items} unread={unread} name={name} email={email}
          menuButton={<MobileMenu role={role} items={items} unread={unread} name={label} />} />
        <main id="main" aria-label={`${role} workspace`} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:py-6">{children}</main>
        <MobileBottomNav role={role} items={items} />
      </div>
    </div>
  );
}
