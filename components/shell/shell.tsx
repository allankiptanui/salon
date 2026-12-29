'use client';

import type { NavItem } from '@/lib/nav';
import { WorkspacePreferenceHydrator } from '@/components/workspace-preference-hydrator';
import { MobileMenu, Sidebar } from './sidebar';
import { Topbar } from './topbar';

export function Shell({ role, items, unread, name, email, userId, ownerAccess = false, children }: {
  role: string; items: NavItem[]; unread: number; name: string; email: string;
  userId: string; ownerAccess?: boolean; children: React.ReactNode;
}) {
  const label = name || email;
  return (
    <div className="flex min-h-dvh" data-portal-role={role}>
      <WorkspacePreferenceHydrator userId={userId} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-ink focus:px-4 focus:py-3 focus:text-ink-fg">
        Skip to main content
      </a>
      <Sidebar role={role} items={items} unread={unread} name={label} ownerAccess={ownerAccess} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar role={role} items={items} unread={unread} name={name} email={email}
          menuButton={<MobileMenu role={role} items={items} unread={unread} name={label} ownerAccess={ownerAccess} />} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
