import { describe, it, expect } from 'vitest';
import { appointmentReadBranchScope, can, homeFor, isRole, ROLES } from '../lib/permissions';
import { bookBody, pageQuery, slotsQuery, statusBody } from '../lib/salon-schemas';

describe('permissions', () => {
  it('customers can book and cancel own, nothing else', () => {
    expect(can('customer', 'appointment:book')).toBe(true);
    expect(can('customer', 'appointment:read_all')).toBe(false);
    expect(can('customer', 'user:manage')).toBe(false);
    expect(can('customer', 'appointment:update_assigned')).toBe(false);
  });
  it('staff cannot see all appointments or manage users', () => {
    expect(can('staff', 'appointment:update_assigned')).toBe(true);
    expect(can('staff', 'appointment:read_all')).toBe(false);
    expect(can('staff', 'user:manage')).toBe(false);
  });
  it('reception can operate its assigned till but cannot reconcile or approve refunds', () => {
    expect(can('receptionist', 'cash:collect')).toBe(true);
    expect(can('receptionist', 'cash:manage')).toBe(true);
    expect(can('receptionist', 'cash:reconcile')).toBe(false);
    expect(can('receptionist', 'cash:refund')).toBe(false);
    expect(can('receptionist', 'reports:view')).toBe(false);
    expect(can('receptionist', 'audit:view')).toBe(false);
    expect(can('receptionist', 'user:manage')).toBe(false);
    expect(can('receptionist', 'branch:assign')).toBe(false);
  });
  it('managers run operations but not users/audit; admin has all', () => {
    expect(can('manager', 'reports:view')).toBe(true);
    expect(can('manager', 'user:manage')).toBe(false);
    expect(can('manager', 'audit:view')).toBe(false);
    expect(can('admin', 'user:manage')).toBe(true);
    expect(can('admin', 'reports:view')).toBe(true);
  });
  it('scopes manager appointment reads to assigned branches and admin to active branches', () => {
    const managerBranches = ['branch-a', 'branch-b'];
    const adminBranches = ['branch-a', 'branch-b', 'branch-c'];
    expect(appointmentReadBranchScope('manager', managerBranches)).toEqual(managerBranches);
    expect(appointmentReadBranchScope('admin', adminBranches)).toEqual(adminBranches);
    expect(appointmentReadBranchScope('staff', managerBranches)).toBeNull();
    expect(appointmentReadBranchScope('customer', managerBranches)).toBeNull();
    expect(appointmentReadBranchScope('receptionist', managerBranches)).toBeNull();
    expect(appointmentReadBranchScope('manager', [])).toEqual([]);
  });
  it('rejects unknown or missing roles', () => {
    expect(can('superuser', 'user:manage')).toBe(false);
    expect(can(undefined, 'appointment:book')).toBe(false);
    expect(isRole('admin')).toBe(true);
    expect(isRole('root')).toBe(false);
  });
  it('every role has a home path', () => {
    for (const r of ROLES) expect(homeFor(r)).toBe(`/app/${r}`);
  });
});

describe('request validation', () => {
  const id = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
  const branchId = '8a1f3e5d-7c9b-4a2d-8e6f-1b3c5d7e9f20';
  it('accepts a valid booking and rejects bad ones', () => {
    expect(bookBody.safeParse({ branchId, serviceId: id, staffId: id, startsAt: '2026-12-10T09:00:00+03:00', recipientAge: 18, recipientName: 'Adult Customer' }).success).toBe(true);
    expect(bookBody.safeParse({ branchId, serviceId: 'x', staffId: id, startsAt: '2026-12-10T09:00:00+03:00', recipientAge: 18, recipientName: 'Adult Customer' }).success).toBe(false);
    expect(bookBody.safeParse({ branchId, serviceId: id, staffId: id, startsAt: 'tomorrow', recipientAge: 18, recipientName: 'Adult Customer' }).success).toBe(false);
    expect(bookBody.safeParse({ branchId, serviceId: id, staffId: id, startsAt: '2026-12-10T09:00:00Z', recipientAge: 18, recipientName: 'Adult Customer', notes: 'x'.repeat(501) }).success).toBe(false);
  });
  it('validates slot queries, statuses and paging', () => {
    expect(slotsQuery.safeParse({ branch: branchId, service: id, staff: id, date: '2026-12-10' }).success).toBe(true);
    expect(slotsQuery.safeParse({ branch: branchId, service: id, staff: id, date: '10/12/2026' }).success).toBe(false);
    expect(statusBody.safeParse({ status: 'confirmed' }).success).toBe(true);
    expect(statusBody.safeParse({ status: 'arrived' }).success).toBe(true);
    expect(statusBody.safeParse({ status: 'pending' }).success).toBe(false);
    expect(pageQuery.parse({}).pageSize).toBe(20);
    expect(pageQuery.safeParse({ pageSize: '500' }).success).toBe(false);
  });
});
