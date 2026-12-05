import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { isRole, type Role } from '@/lib/permissions';
import { admin } from '@/lib/supabase/admin';
import { SignOut } from '@/components/sign-out';

export const dynamic = 'force-dynamic';

const NAV: Partial<Record<Role, [string, string][]>> = {
  staff: [['', 'Home'], ['/schedule', 'Schedule'], ['/history', 'History'], ['/hours', 'My hours'], ['/notifications', 'Notifications'], ['/profile', 'Profile']],
  manager: [['', 'Dashboard'], ['/bookings', 'Bookings'], ['/services', 'Services'], ['/team', 'Team'], ['/customers', 'Customers'], ['/reports', 'Reports'], ['/notifications', 'Notifications'], ['/profile', 'Profile']],
  admin: [['', 'Dashboard'], ['/bookings', 'Bookings'], ['/services', 'Services'], ['/team', 'Team'], ['/customers', 'Customers'], ['/reports', 'Reports'], ['/notifications', 'Notifications'], ['/profile', 'Profile']],
  customer: [['', 'Home'], ['/book', 'Book'], ['/appointments', 'My appointments'], ['/notifications', 'Notifications'], ['/profile', 'Profile']]
};

export default async function AreaLayout({ children, params }: { children: React.ReactNode; params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  const allowed: Role[] = role === 'admin' ? ['admin'] : role === 'manager' ? ['manager', 'admin'] : [role];
  const s = await requireRole(allowed);

  const { count: unread } = await admin().from('notifications')
    .select('id', { count: 'exact', head: true }).eq('user_id', s.userId).is('read_at', null);
  const nav = NAV[role] ?? [['', 'Home']];

  return (
    <div className="min-h-screen">
      <header className="border-b border-fg/10">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3">
          <span className="font-semibold">Lilland Salon <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-xs text-brand">{role}</span></span>
          <nav className="order-3 flex w-full gap-1 overflow-x-auto text-sm sm:order-none sm:w-auto">
            {nav.map(([path, label]) => (
              <Link key={path} href={`/app/${role}${path}`} className="whitespace-nowrap rounded-full px-3 py-2 text-muted hover:bg-fg/5 hover:text-fg">
                {label}
                {path === '/notifications' && !!unread && <span className="ml-1.5 rounded-full bg-brand px-1.5 text-[10px] text-brand-fg">{unread}</span>}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="hidden md:inline">{s.fullName ?? s.email}</span><SignOut />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
    </div>
  );
}
