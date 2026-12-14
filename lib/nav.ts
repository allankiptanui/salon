import type { Role } from '@/lib/permissions';

export type NavIcon = 'home' | 'book' | 'calendar' | 'bell' | 'user' | 'users' | 'scissors' | 'clipboard' | 'chart' | 'settings' | 'scroll' | 'image' | 'clock' | 'history' | 'building' | 'inbox';
export type NavSection = 'Overview' | 'Appointments' | 'Daily operations' | 'Customer experience' | 'Finance' | 'People' | 'Insights' | 'Business setup' | 'Account' | 'Your salon' | 'My work' | 'Performance';
export type NavItem = { path: string; label: string; icon: NavIcon; section?: NavSection; badgeCount?: number };
const item = (path: string, label: string, icon: NavIcon, section: NavSection): NavItem => ({ path, label, icon, section });
const home = (label = 'Dashboard'): NavItem => item('', label, 'home', 'Overview');
const account: NavItem[] = [item('/notifications', 'Notifications', 'bell', 'Account'), item('/profile', 'Profile & preferences', 'user', 'Account'), item('/settings', 'Settings & policies', 'settings', 'Account')];
const cash = item('/cash', 'Cash desk', 'history', 'Finance');
const handover = item('/handover', 'Shift handover', 'clipboard', 'Daily operations');

const management: NavItem[] = [
  item('/arrivals', 'Arrivals workspace', 'inbox', 'Daily operations'),
  item('/walk-ins', 'Walk-in bookings', 'book', 'Daily operations'),
  item('/inventory', 'Inventory', 'clipboard', 'Daily operations'),
  item('/calendar', 'Team calendar', 'calendar', 'Daily operations'),
  item('/bookings', 'Appointments', 'clipboard', 'Daily operations'),
  item('/waitlist', 'Waiting list', 'clock', 'Daily operations'),
  item('/replacements', 'Appointment replacements', 'clipboard', 'Daily operations'),
  item('/followups', 'Follow-ups', 'inbox', 'Daily operations'),
  item('/check-in-qr', 'Entrance QR codes', 'image', 'Business setup'),
  handover,
  item('/customers', 'Customer directory', 'user', 'Customer experience'),
  item('/reviews', 'Reviews & feedback', 'chart', 'Customer experience'),
  item('/rewards', 'Loyalty & rewards', 'history', 'Customer experience'),
  item('/gallery', 'Gallery', 'image', 'Customer experience'),
  cash,
  item('/discounts', 'Discounts', 'chart', 'Finance'),
  item('/commissions', 'Commissions', 'chart', 'Finance'),
  item('/services', 'Services & pricing', 'scissors', 'Business setup'),
  item('/team', 'Team', 'users', 'People'),
  item('/workforce', 'Availability & hours', 'clock', 'People'),
  item('/performance', 'Staff performance', 'chart', 'Insights'),
  item('/history', 'Service history', 'history', 'Insights'),
  item('/reports', 'Business reports', 'chart', 'Insights')
];

export const NAV: Record<Role, NavItem[]> = {
  customer: [
    home('Home'),
    item('/book', 'Book an appointment', 'book', 'Appointments'),
    item('/appointments', 'My appointments', 'calendar', 'Appointments'),
    item('/waitlist', 'Waiting list', 'clock', 'Appointments'),
    item('/replacements', 'Stylist changes', 'clipboard', 'Appointments'),
    item('/requests', 'My requests', 'inbox', 'Your salon'),
    item('/family', 'Family profiles', 'users', 'Your salon'),
    item('/rewards', 'Rewards', 'history', 'Your salon'),
    item('/policies', 'Salon policies', 'scroll', 'Your salon'),
    ...account
  ],
  staff: [
    home('My day'),
    item('/schedule', 'My daily schedule', 'calendar', 'My work'),
    item('/calendar', 'My calendar', 'calendar', 'My work'),
    item('/bookings', 'Appointments', 'clipboard', 'My work'),
    item('/inventory', 'Backbar products', 'clipboard', 'My work'),
    item('/replacements', 'Replacement requests', 'clipboard', 'My work'),
    item('/history', 'Service history', 'history', 'My work'),
    item('/hours', 'Working hours', 'clock', 'My work'),
    item('/workforce', 'Attendance & overtime', 'clock', 'My work'),
    item('/requests', 'My requests', 'inbox', 'My work'),
    item('/performance', 'My performance', 'chart', 'Performance'),
    ...account
  ],
  receptionist: [
    home('Reception'),
    item('/arrivals', 'Arrivals workspace', 'inbox', 'Daily operations'),
    item('/walk-ins', 'Walk-in bookings', 'book', 'Daily operations'),
    item('/calendar', 'Appointment calendar', 'calendar', 'Daily operations'),
    item('/bookings', 'Appointments', 'clipboard', 'Daily operations'),
    item('/inventory', 'Product availability', 'clipboard', 'Daily operations'),
    item('/replacements', 'Appointment replacements', 'clipboard', 'Daily operations'),
    handover,
    item('/customers', 'Customer directory', 'user', 'Customer experience'),
    item('/workforce', 'Workforce & overtime', 'clock', 'People'),
    item('/requests', 'Requests', 'inbox', 'People'),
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
    item('/staff-transfers', 'Staff transfers', 'users', 'People'),
    item('/branches', 'Branches', 'building', 'Business setup'),
    item('/users', 'User access', 'users', 'Business setup'),
    item('/age-pricing', 'Age-based pricing', 'settings', 'Business setup'),
    item('/waiver-policy', 'Deposit waiver policy', 'scroll', 'Business setup'),
    item('/policies', 'Policies', 'scroll', 'Business setup'),
    item('/approvals', 'Approvals', 'inbox', 'Business setup'),
    item('/requests', 'Requests & approvals', 'inbox', 'Business setup'),
    item('/audit', 'Audit log', 'scroll', 'Business setup'),
    item('/customer-feed', 'Customer engagement', 'image', 'Customer experience'),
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

export function canSeeSettingsCard(role: Role, title: string): boolean {
  if (title === 'Payments & cash control') return ['receptionist', 'manager', 'admin'].includes(role);
  if (title === 'Salon profile & branches') return ['manager', 'admin'].includes(role);
  if (title === 'Team & workforce') return role !== 'customer';
  if (title === 'Customer experience') return role !== 'staff';
  if (title === 'Integrations & data') return role === 'admin';
  return true;
}
