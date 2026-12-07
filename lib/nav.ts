import type { Role } from '@/lib/permissions';

export type NavIcon = 'home' | 'book' | 'calendar' | 'bell' | 'user' | 'users' | 'scissors' | 'clipboard' | 'chart' | 'settings' | 'scroll' | 'image' | 'clock' | 'history' | 'building' | 'inbox';
export type NavItem = { path: string; label: string; icon: NavIcon };
const home = (label = 'Dashboard'): NavItem => ({ path: '', label, icon: 'home' });
const tail: NavItem[] = [{ path: '/notifications', label: 'Notifications', icon: 'bell' }, { path: '/profile', label: 'Profile', icon: 'user' }];
const cash: NavItem = { path: '/cash', label: 'Cash management', icon: 'history' };
const mgmt: NavItem[] = [
  { path: '/calendar', label: 'Calendar', icon: 'calendar' }, { path: '/bookings', label: 'Bookings', icon: 'clipboard' }, { path: '/walk-ins', label: 'Walk-ins', icon: 'users' }, { path: '/queue', label: 'Live queue', icon: 'clock' }, { path: '/discounts', label: 'Discounts', icon: 'chart' }, cash,
  { path: '/services', label: 'Services', icon: 'scissors' }, { path: '/team', label: 'Team', icon: 'users' }, { path: '/gallery', label: 'Gallery', icon: 'image' },
  { path: '/customers', label: 'Customers', icon: 'user' }, { path: '/reports', label: 'Reports', icon: 'chart' }, { path: '/performance', label: 'Performance', icon: 'chart' },
  { path: '/workforce', label: 'Workforce', icon: 'clock' }, { path: '/commissions', label: 'Commissions', icon: 'chart' }, { path: '/followups', label: 'Follow-ups', icon: 'inbox' },
  { path: '/reviews', label: 'Reviews', icon: 'chart' }, { path: '/waitlist', label: 'Waitlist', icon: 'clock' }, { path: '/rewards', label: 'Rewards', icon: 'history' }
];

export const NAV: Record<Role, NavItem[]> = {
  customer: [home('Home'), { path: '/book', label: 'Book', icon: 'book' }, { path: '/appointments', label: 'My appointments', icon: 'calendar' }, { path: '/family', label: 'Family profiles', icon: 'users' }, { path: '/calendar-settings', label: 'Calendar sync', icon: 'calendar' }, { path: '/reports', label: 'My reports', icon: 'chart' }, { path: '/policies', label: 'Policies', icon: 'scroll' }, { path: '/waitlist', label: 'Waitlist', icon: 'clock' }, { path: '/rewards', label: 'Rewards', icon: 'history' }, ...tail],
  staff: [home('Home'), { path: '/schedule', label: 'Schedule', icon: 'calendar' }, { path: '/calendar', label: 'Calendar', icon: 'calendar' }, { path: '/calendar-settings', label: 'Calendar sync', icon: 'calendar' }, { path: '/bookings', label: 'My bookings', icon: 'clipboard' }, { path: '/history', label: 'History', icon: 'history' }, { path: '/hours', label: 'My hours', icon: 'clock' }, { path: '/performance', label: 'My performance', icon: 'chart' }, ...tail],
  receptionist: [home('Reception'), { path: '/calendar', label: 'Calendar', icon: 'calendar' }, { path: '/bookings', label: 'Bookings', icon: 'clipboard' }, { path: '/walk-ins', label: 'Walk-ins', icon: 'users' }, { path: '/queue', label: 'Live queue', icon: 'clock' }, { path: '/customers', label: 'Customers', icon: 'user' }, cash, ...tail],
  manager: [home(), ...mgmt, { path: '/requests', label: 'Requests', icon: 'inbox' }, ...tail],
  admin: [home(), ...mgmt, { path: '/users', label: 'Users', icon: 'users' }, { path: '/branches', label: 'Branches', icon: 'building' }, { path: '/age-pricing', label: 'Age pricing', icon: 'settings' }, { path: '/requests', label: 'Manager requests', icon: 'inbox' }, { path: '/approvals', label: 'Approvals', icon: 'inbox' }, { path: '/audit', label: 'Audit log', icon: 'scroll' }, { path: '/settings', label: 'Settings', icon: 'settings' }, { path: '/customer-feed', label: 'Customer feed', icon: 'image' }, { path: '/policies', label: 'Policy centre', icon: 'scroll' }, ...tail]
};

export function isActive(pathname: string, role: string, item: NavItem): boolean {
  const base = `/app/${role}${item.path}`;
  return item.path === '' ? pathname === base : pathname === base || pathname.startsWith(base + '/');
}
export function crumbs(pathname: string, role: string, items: NavItem[]): { label: string; href?: string }[] {
  const root = `/app/${role}`;
  const out: { label: string; href?: string }[] = [{ label: items[0]?.label ?? 'Home', href: root }];
  const rest = pathname.startsWith(root) ? pathname.slice(root.length).split('/').filter(Boolean) : [];
  let acc = root;
  rest.forEach((seg, i) => {
    acc += `/${seg}`;
    const hit = items.find((n) => n.path === `/${seg}` && i === 0);
    const label = hit?.label ?? (/^[0-9a-f-]{20,}$/i.test(seg) ? 'Details' : seg.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));
    out.push({ label, href: i === rest.length - 1 ? undefined : acc });
  });
  return out;
}
