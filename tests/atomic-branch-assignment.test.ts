import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220115900_atomic_salon_branch_assignment_change_v1.sql',
  'utf8'
);
const branchAccess = readFileSync('app/api/v1/admin/branch-access/route.ts', 'utf8');
const branchAssignments = readFileSync('app/api/v1/admin/branch-assignments/route.ts', 'utf8');

describe('atomic salon branch assignment changes', () => {
  it('locks the target membership and branch assignment rows before counting active access', () => {
    const membershipLock = migration.indexOf('from public.salon_memberships m');
    const assignmentLock = migration.indexOf('from public.salon_branch_assignments a', migration.indexOf('perform 1'));
    const count = migration.indexOf('select count(*) into v_active_count');
    const update = migration.indexOf('update public.salon_branch_assignments');
    expect(membershipLock).toBeGreaterThanOrEqual(0);
    expect(migration.indexOf('for update', membershipLock)).toBeGreaterThan(membershipLock);
    expect(assignmentLock).toBeGreaterThan(membershipLock);
    expect(migration.indexOf('for update', assignmentLock)).toBeGreaterThan(assignmentLock);
    expect(count).toBeGreaterThan(assignmentLock);
    expect(update).toBeGreaterThan(count);
  });

  it('refuses to remove the last active branch and records changes transactionally', () => {
    expect(migration).toContain("if v_active_count <= 1 then");
    expect(migration).toContain("raise exception 'last_branch_access'");
    expect(migration).toContain("insert into public.audit_logs");
    expect(migration).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(migration).toMatch(/from\s+public\s*,\s*anon\s*,\s*authenticated/i);
    expect(migration).toContain("to service_role");
  });

  it('routes both branch access interfaces through the same database boundary', () => {
    expect(branchAccess).toContain("rpc('set_salon_branch_assignment_for_salon'");
    expect(branchAssignments).toContain("rpc('set_salon_branch_assignment_for_salon'");
    expect(branchAccess).not.toContain(".from('salon_branch_assignments').update");
    expect(branchAssignments).not.toContain(".from('salon_branch_assignments').upsert");
  });
});
