import type { Role } from '@/lib/permissions';

export type NavIcon = 'home' | 'book' | 'calendar' | 'bell' | 'user' | 'users' | 'scissors' | 'clipboard' | 'chart' | 'settings' | 'scroll' | 'image' | 'clock' | 'history' | 'building' | 'inbox';
export type NavSection = 'Overview' | 'Appointments' | 'Operations' | 'Customers' | 'Cash desk' | 'Workforce' | 'Insights' | 'Business setup' | 'Account' | 'Your salon' | 'My work' | 'Performance';
export type NavItem = { path: string; label: string; icon: NavIcon; section?: NavSection };
const item = (path: string, label: string, icon: NavIcon, section: NavSection): NavItem => ({ path, label, icon, section });
const home = (label = 'Dashboard'): NavItem => item('', label, 'home', 'Overview');
const account: NavItem[] = [item('/notifications', 'Notifications', 'bell', 'Account'), item('/profile', 'Profile & preferences', 'user', 'Account')];
const cash = item('/cash', 'Cash desk', 'history', 'Cash desk');

const management: NavItem[] = [
  item('/calendar', 'Calendar', 'calendar', 'Operations'),
  item('/bookings', 'Appointments', 'clipboard', 'Operations'),
  item('/walk-ins', 'Walk-in customers', 'users', 'Operations'),
  item('/queue', 'Live queue', 'clock', 'Operations'),
  item('/waitlist', 'Waiting list', 'clock', 'Operations'),
  item('/followups', 'Follow-ups', 'inbox', 'Operations'),
  item('/customers', 'Customer directory', 'user', 'Customers'),
  item('/reviews', 'Reviews & feedback', 'chart', 'Customers'),
  item('/rewards', 'Loyalty & rewards', 'history', 'Customers'),
  item('/gallery', 'Gallery', 'image', 'Customers'),
  cash,
  item('/discounts', 'Discounts', 'chart', 'Cash desk'),
  item('/commissions', 'Commissions', 'chart', 'Cash desk'),
  item('/services', 'Services & pricing', 'scissors', 'Business setup'),
  item('/team', 'Team', 'users', 'Workforce'),
  item('/workforce', 'Availability & hours', 'clock', 'Workforce'),
  item('/performance', 'Staff performance', 'chart', 'Insights'),
  item('/reports', 'Business reports', 'chart', 'Insights')
];

export const NAV: Record<Role, NavItem[]> = {
  customer: [
    home('Home'),
    item('/book', 'Book an appointment', 'book', 'Appointments'),
    item('/appointments', 'My appointments', 'calendar', 'Appointments'),
    item('/waitlist', 'Waiting list', 'clock', 'Appointments'),
    item('/family', 'Family profiles', 'users', 'Your salon'),
    item('/rewards', 'Rewards', 'history', 'Your salon'),
    item('/policies', 'Salon policies', 'scroll', 'Your salon'),
    ...account
  ],
  staff: [
    home('My day'),
    item('/schedule', 'Today’s schedule', 'calendar', 'My work'),
    item('/calendar', 'Calendar', 'calendar', 'My work'),
    item('/bookings', 'Appointments', 'clipboard', 'My work'),
    item('/history', 'Service history', 'history', 'My work'),
    item('/hours', 'Working hours', 'clock', 'My work'),
    item('/performance', 'My performance', 'chart', 'Performance'),
    ...account
  ],
  receptionist: [
    home('Reception'),
    item('/calendar', 'Appointment calendar', 'calendar', 'Operations'),
    item('/bookings', 'Appointments', 'clipboard', 'Operations'),
    item('/walk-ins', 'Walk-in customers', 'users', 'Operations'),
    item('/queue', 'Live queue', 'clock', 'Operations'),
    item('/waitlist', 'Waiting list', 'clock', 'Operations'),
    item('/customers', 'Customer directory', 'user', 'Customers'),
    cash,
    ...account
  ],
  manager: [
    home(),
    ...management,
    item('/requests', 'Requests & approvals', 'inbox', 'Business setup'),
    ...account
  ],
  admin: [
    home(),
    ...management,
    item('/branches', 'Branches', 'building', 'Business setup'),
    item('/users', 'User access', 'users', 'Business setup'),
    item('/age-pricing', 'Age-based pricing', 'settings', 'Business setup'),
    item('/waiver-policy', 'Deposit waiver policy', 'scroll', 'Business setup'),
    item('/policies', 'Policies', 'scroll', 'Business setup'),
    item('/settings', 'Business settings', 'settings', 'Business setup'),
    item('/approvals', 'Approvals', 'inbox', 'Business setup'),
    item('/requests', 'Manager requests', 'inbox', 'Business setup'),
    item('/audit', 'Audit log', 'scroll', 'Business setup'),
    item('/customer-feed', 'Customer engagement', 'image', 'Customers'),
    ...account
  ]
};

export function isActive(pathname: string, role: string, navItem: NavItem): boolean {
  const base = `/app/${role}${navItem.path}`;
  return navItem.path === '' ? pathname === base : pathname === base || pathname.startsWith(base + '/');
}

export function crumbs(pathname: string, role: string, items: NavItem[]): { label: string; href?: string }[] {
  const root = `/app/${role}`;
  const out: { label: string; href?: string }[] = [{ label: items[0]?.label ?? 'Home', href: root }];
  const rest = pathname.startsWith(root) ? pathname.slice(root.length).split('/').filter(Boolean) : [];
  let acc = root;
  rest.forEach((seg, i) => {
    acc += `/${seg}`;
    const hit = items.find((navItem) => navItem.path === `/${seg}` && i === 0);
    const label = hit?.label ?? (/^[0-9a-f-]{20,}$/i.test(seg) ? 'Details' : seg.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));
    out.push({ label, href: i === rest.length - 1 ? undefined : acc });
  });
  return out;
}
