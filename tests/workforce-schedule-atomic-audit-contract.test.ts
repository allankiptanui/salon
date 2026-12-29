import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const route = readFileSync('app/api/v1/salon/workforce-schedules/route.ts', 'utf8');
const migration = readFileSync('supabase/migrations/20261229161333_workforce_schedule_atomic_audit_authorization_locking_v1.sql', 'utf8');
const acceptance = readFileSync('supabase/tests/workforce_schedule_atomic_audit_acceptance.sql', 'utf8');

describe('atomic workforce schedule management', () => {
  it('routes both mutations through the trusted atomic RPC and requires idempotency', () => {
    expect(route).toContain("rpc('manage_workforce_schedule_for_salon'");
    expect(route).toContain("req.headers.get('Idempotency-Key')");
    expect(route).not.toContain(".from('workforce_schedules').insert");
    expect(route).not.toContain(".from('workforce_schedules').delete");
    expect(route).toContain('g.s.userId');
    expect(route).toContain('g.s.salonId');
  });

  it('revalidates active actor, branch and target assignment in the database', () => {
    expect(migration).toContain("v_actor_role not in ('admin','owner')");
    expect(migration).toContain("v_target_role not in ('manager','receptionist')");
    expect(migration).toContain('p.suspended_at is null');
    expect(migration).toContain('p.deleted_at is null');
    expect(migration).toContain('a.branch_id=p_branch_id');
    expect(migration).toContain('b.salon_id=p_salon');
  });

  it('commits operation idempotency and audit records with the schedule mutation', () => {
    expect(migration).toContain('workforce_schedule_operations');
    expect(migration).toContain('schedule_idempotency_conflict');
    expect(migration).toContain('workforce.schedule_created');
    expect(migration).toContain('workforce.schedule_deleted');
    expect(migration).toContain('insert into public.audit_logs');
    expect(acceptance).toContain('identical_create_retry');
    expect(acceptance).toContain('tenant_isolation');
    expect(acceptance).toContain('delete_retry');
  });

  it('exposes the RPC only to the trusted server role', () => {
    expect(migration).toMatch(/from\s+public\s*,\s*anon\s*,\s*authenticated/i);
    expect(migration).toContain('to service_role');
  });
});
