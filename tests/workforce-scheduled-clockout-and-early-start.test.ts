import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220122302_workforce_active_appointment_clockout_and_early_start_guards_v1.sql',
  'utf8'
);

describe('workforce scheduled transition guards', () => {
  it('does not auto-clock out a shift while an appointment is active', () => {
    expect(migration).toContain("a.status = 'in_service' and a.service_ended_at is null");
    expect(migration).toContain('a.service_started_at is not null and a.service_ended_at is null');
    expect(migration).toContain("a.status = 'confirmed' and a.starts_at <= now() and a.ends_at > now()");
    expect(migration).toContain('then\n        continue;');
  });

  it('records the later actual service end in clock-out and break accounting', () => {
    expect(migration).toContain('coalesce(max(coalesce(a.service_ended_at, a.ends_at)), v_scheduled_end)');
    expect(migration).toContain('set ended_at = v_clock_out_at');
    expect(migration).toContain('set clock_out_at = v_clock_out_at');
    expect(migration).toContain("'clock_out_at', v_clock_out_at");
    expect(migration).toContain("'overtime_minutes'");
  });

  it('revalidates staff identity, membership, staff profile and branch before early-start transition', () => {
    expect(migration).toContain('from public.profiles p');
    expect(migration).toContain('p.suspended_at is null');
    expect(migration).toContain('p.deleted_at is null');
    expect(migration).toContain("m.role = 'staff'");
    expect(migration).toContain('m.active');
    expect(migration).toContain('sp.active');
    expect(migration).toContain('sp.branch_id = v_request.branch_id');
    expect(migration).toContain('b.active');
    expect(migration).toContain('for share of p, m, sp, b');
    expect(migration).toContain("status = 'needs_review'");
    expect(migration).toContain("'staff_or_branch_inactive'");
  });

  it('retains SECURITY DEFINER functions with an empty search path', () => {
    expect(migration.match(/security\\s+definer/gi)).toHaveLength(2);
    expect(migration.match(/set\\s+search_path\\s*=\\s*''/gi)).toHaveLength(2);
  });
});
