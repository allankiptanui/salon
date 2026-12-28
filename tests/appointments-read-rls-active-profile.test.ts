import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220120618_appointments_read_rls_active_profile_guard_v1.sql',
  'utf8'
);

describe('appointments read RLS active-profile boundary', () => {
  it('requires a non-suspended, non-deleted profile for every appointment read path', () => {
    expect(migration).toContain('active_profile.id = (SELECT auth.uid())');
    expect(migration).toContain('active_profile.suspended_at IS NULL');
    expect(migration).toContain('active_profile.deleted_at IS NULL');
    expect(migration).toContain('AND (');
    expect(migration).toContain('customer_id = (SELECT auth.uid())');
    expect(migration).toContain("m.role = 'staff'");
    expect(migration).toContain("m.role IN ('owner', 'admin')");
    expect(migration).toContain('public.can_read_salon_branch(salon_id, branch_id)');
  });

  it('makes the manager/receptionist branch helper reject suspended and deleted profiles', () => {
    expect(migration).toContain('profile_record.id = (SELECT auth.uid())');
    expect(migration).toContain('profile_record.suspended_at IS NULL');
    expect(migration).toContain('profile_record.deleted_at IS NULL');
    expect(migration).toContain("membership_record.role IN ('manager', 'receptionist')");
    expect(migration).toContain('assignment_record.active');
  });

  it('keeps the helper SECURITY DEFINER with an empty search path and narrow execution grants', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain("SET search_path TO ''");
    expect(migration).toContain('FROM PUBLIC, anon, authenticated, service_role');
    expect(migration).toContain('TO authenticated, service_role');
    expect(migration).toContain('FOR SELECT');
    expect(migration).toContain('TO authenticated');
  });
});
