import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220122238_salon_staff_management_active_actor_guard_v1.sql',
  'utf8'
);

describe('salon staff management active-actor guard', () => {
  it('locks and validates the actor profile before reading salon membership', () => {
    expect(migration).toContain('FROM public.profiles p');
    expect(migration).toContain('p.id = p_actor');
    expect(migration).toContain('p.suspended_at IS NULL');
    expect(migration).toContain('p.deleted_at IS NULL');
    expect(migration).toContain('FOR SHARE');
    expect(migration.indexOf('FROM public.profiles p')).toBeLessThan(
      migration.indexOf('FROM public.salon_memberships m')
    );
  });

  it('preserves owner/admin/manager authorization and manager branch scope', () => {
    expect(migration).toContain("NOT IN ('owner', 'admin', 'manager')");
    expect(migration).toContain('public.salon_branch_assignments');
    expect(migration).toContain('ba.branch_id = v_branch');
    expect(migration).toContain('ba.active');
  });

  it('preserves staff, service and schedule validation plus the atomic update/audit writes', () => {
    expect(migration).toContain('FOR UPDATE');
    expect(migration).toContain('public.salon_services');
    expect(migration).toContain('public.staff_profiles');
    expect(migration).toContain('public.staff_services');
    expect(migration).toContain('public.staff_hours');
    expect(migration).toContain('public.audit_logs');
    expect(migration).toContain('invalid_hours');
  });

  it('keeps the SECURITY DEFINER writer on an empty search path', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain("SET search_path TO ''");
  });
});
