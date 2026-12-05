import { describe, it, expect } from 'vitest';
import { broadcastBody, settingsBody, userPatch, DB_ERRORS } from '../lib/salon-schemas';
import { canCancel } from '../lib/salon/dates';
import { can } from '../lib/permissions';

describe('admin request validation', () => {
  it('user patch needs a change and a valid role', () => {
    expect(userPatch.safeParse({ role: 'staff' }).success).toBe(true);
    expect(userPatch.safeParse({ suspended: true }).success).toBe(true);
    expect(userPatch.safeParse({}).success).toBe(false);
    expect(userPatch.safeParse({ role: 'owner' }).success).toBe(false);
  });
  it('settings ranges', () => {
    const ok = { salon_name: 'Lilland', salon_phone: '', salon_address: '', lead_minutes: 60, cancel_hours: 2 };
    expect(settingsBody.safeParse(ok).success).toBe(true);
    expect(settingsBody.safeParse({ ...ok, lead_minutes: 5000 }).success).toBe(false);
    expect(settingsBody.safeParse({ ...ok, cancel_hours: 100 }).success).toBe(false);
    expect(settingsBody.safeParse({ ...ok, salon_name: '' }).success).toBe(false);
  });
  it('broadcast rules', () => {
    expect(broadcastBody.safeParse({ audience: 'customers', title: 'Hours' }).success).toBe(true);
    expect(broadcastBody.safeParse({ audience: 'everyone', title: 'x' }).success).toBe(false);
    expect(broadcastBody.safeParse({ audience: 'all', title: ' ' }).success).toBe(false);
    expect(broadcastBody.safeParse({ audience: 'all', title: 'x'.repeat(81) }).success).toBe(false);
  });
  it('every database error code has a friendly HTTP mapping', () => {
    for (const c of ['last_admin', 'cannot_change_self', 'has_future_appointments', 'invalid_setting', 'too_late_to_cancel', 'slot_unavailable'])
      expect(DB_ERRORS[c] !== undefined).toBe(true);
  });
});

describe('configurable cancel window + admin-only permissions', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('respects hours', () => {
    expect(canCancel('pending', '2026-12-01T20:00:00Z', now, 12)).toBe(false);
    expect(canCancel('pending', '2026-12-01T23:00:00Z', now, 12)).toBe(true);
    expect(canCancel('pending', '2026-12-01T10:30:00Z', now, 0)).toBe(true);
  });
  it('only admins manage users and see audit', () => {
    expect(can('admin', 'user:manage')).toBe(true);
    expect(can('manager', 'user:manage')).toBe(false);
    expect(can('manager', 'audit:view')).toBe(false);
    expect(can('staff', 'audit:view')).toBe(false);
  });
});
