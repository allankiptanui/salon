import { describe, it, expect } from 'vitest';
import { NAV, isActive, crumbs } from '@/lib/nav';
import { can } from '@/lib/permissions';
import { canSeeSettingsCard } from '@/lib/nav';

describe('nav', () => {
  it('every role has a home item first and a profile item', () => {
    for (const r of ['customer', 'staff', 'receptionist', 'manager', 'admin'] as const) {
      expect(NAV[r][0].path).toBe('');
      expect(NAV[r].some((i) => i.path === '/profile')).toBe(true);
    }
  });
  it('receptionists have dedicated navigation with notifications and cash access', () => {
    expect(NAV.receptionist.some((item) => item.path === '/cash')).toBe(true);
    expect(NAV.receptionist.some((item) => item.path === '/walk-ins')).toBe(true);
    expect(NAV.receptionist.some((item) => item.path === '/notifications')).toBe(true);
    expect(NAV.receptionist.some((item) => item.path === '/calendar')).toBe(true);
    expect(NAV.receptionist.some((item) => item.path === '/customers')).toBe(true);
  });
  it('groups management navigation by tasks and exposes staff attendance', () => {
    expect(NAV.admin.some((item) => item.section === 'Daily operations')).toBe(true);
    expect(NAV.admin.some((item) => item.section === 'Customer experience')).toBe(true);
    expect(NAV.admin.some((item) => item.section === 'Finance')).toBe(true);
    expect(NAV.admin.some((item) => item.section === 'People')).toBe(true);
    expect(NAV.staff.some((item) => item.path === '/workforce')).toBe(true);
  });
  it('settings shortcuts are hidden when their destination is not permitted', () => {
    expect(canSeeSettingsCard('staff','Customer experience')).toBe(false);
    expect(canSeeSettingsCard('manager','Customer experience')).toBe(true);
    expect(canSeeSettingsCard('receptionist','Customer experience')).toBe(true);
    expect(canSeeSettingsCard('staff','Team & workforce')).toBe(true);
    expect(canSeeSettingsCard('staff','Payments & cash control')).toBe(false);
    expect(canSeeSettingsCard('manager','Integrations & data')).toBe(false);
    expect(canSeeSettingsCard('admin','Integrations & data')).toBe(true);
  });
  it('all roles have a personal settings hub while privileged controls stay admin-only', () => {
    for (const role of Object.keys(NAV) as (keyof typeof NAV)[]) expect(NAV[role].some((i) => i.path === '/settings')).toBe(true);
    expect(NAV.admin.some((i) => i.path === '/users')).toBe(true);
    expect(NAV.admin.some((i) => i.path === '/audit')).toBe(true);
    expect(NAV.manager.some((i) => i.path === '/users')).toBe(false);
    expect(NAV.manager.some((i) => i.path === '/audit')).toBe(false);
  });
  it('exposes only pages that match their role access', () => {
    expect(NAV.manager.some((item) => item.path === '/staff-transfers')).toBe(false);
    expect(NAV.admin.some((item) => item.path === '/staff-transfers')).toBe(true);
    expect(NAV.receptionist.some((item) => item.path === '/waitlist')).toBe(false);
    expect(NAV.customer.some((item) => item.path === '/waitlist')).toBe(true);
    expect(NAV.manager.some((item) => item.path === '/waitlist')).toBe(true);
    expect(NAV.admin.some((item) => item.path === '/waitlist')).toBe(true);
  });
  it('no duplicate paths per role', () => {
    for (const items of Object.values(NAV)) expect(new Set(items.map((i) => i.path)).size).toBe(items.length);
  });
  it('home is active only on exact match; sections match sub-pages', () => {
    const [h, , ] = NAV.manager; const bookings = NAV.manager.find((i) => i.path === '/bookings')!;
    expect(isActive('/app/manager', 'manager', h)).toBe(true);
    expect(isActive('/app/manager/bookings', 'manager', h)).toBe(false);
    expect(isActive('/app/manager/bookings/abc', 'manager', bookings)).toBe(true);
    expect(isActive('/app/manager/bookingsX', 'manager', bookings)).toBe(false);
  });
  it('breadcrumbs: home > section > details', () => {
    const c = crumbs('/app/manager/customers/0b9c6f1e-1111-4222-8333-444455556666', 'manager', NAV.manager);
    expect(c.map((x) => x.label)).toEqual(['Dashboard', 'Customer directory', 'Details']);
    expect(c[0].href).toBe('/app/manager'); expect(c[1].href).toBe('/app/manager/customers'); expect(c[2].href).toBe(undefined);
    expect(crumbs('/app/customer', 'customer', NAV.customer)).toEqual([{ label: 'Home', href: '/app/customer' }]);
  });
  it('permissions module still loads', () => { expect(typeof can).toBe('function'); });
});
