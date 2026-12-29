import { describe, it, expect } from 'vitest';
import { NAV, isActive, crumbs } from '@/lib/nav';
import { can } from '@/lib/permissions';

describe('nav', () => {
  it('every role has a home item first and a profile item', () => {
    for (const r of ['customer', 'staff', 'receptionist', 'manager', 'admin'] as const) {
      expect(NAV[r][0].path).toBe('');
      expect(NAV[r].some((i) => i.path === '/profile')).toBe(true);
    }
  });
  it('receptionists have dedicated navigation with notifications and cash access', () => {
    expect(NAV.receptionist.some((item) => item.path === '/cash')).toBe(true);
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
    for (const role of ['staff', 'receptionist', 'manager', 'admin'] as const) {
      expect(NAV[role].some((item) => item.path === '/inventory')).toBe(true);
    }
    expect(NAV.customer.some((item) => item.path === '/inventory')).toBe(false);
  });
  it('only admin sees users, audit and settings', () => {
    const has = (r: 'manager' | 'admin', p: string) => NAV[r].some((i) => i.path === p);
    for (const p of ['/users', '/audit', '/settings']) { expect(has('admin', p)).toBe(true); expect(has('manager', p)).toBe(false); }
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
