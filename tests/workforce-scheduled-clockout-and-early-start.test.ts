import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220122302_workforce_active_appointment_clockout_and_early_start_guards_v1.sql',
  'utf8'
);
const normalizedMigration = migration.replace(/\s+/g, ' ').toLowerCase();
const expectSql = (fragment: string) => {
  expect(normalizedMigration).toContain(fragment.replace(/\s+/g, ' ').toLowerCase());
};

describe('workforce scheduled transition guards', () => {
  it('does not auto-clock out a shift while an appointment is active', () => {
    expectSql("a.status = 'in_service' and a.service_ended_at is null");
    expectSql('a.service_started_at is not null and a.service_ended_at is null');
    expectSql("a.status = 'confirmed' and a.starts_at <= now() and a.ends_at > now()");
    expectSql('then\n        continue;');
  });

  it('records the later actual service end in clock-out and break accounting', () => {
    expectSql('coalesce(max(coalesce(a.service_ended_at, a.ends_at)), v_scheduled_end)');
    expectSql('set ended_at = v_clock_out_at');
    expectSql('set clock_out_at = v_clock_out_at');
    expectSql("'clock_out_at', v_clock_out_at");
    expectSql("'overtime_minutes'");
  });

  it('revalidates staff identity, membership, staff profile and branch before early-start transition', () => {
    expectSql('from public.profiles p');
    expectSql('p.suspended_at is null');
    expectSql('p.deleted_at is null');
    expectSql("m.role = 'staff'");
    expectSql('m.active');
    expectSql('sp.active');
    expectSql('sp.branch_id = v_request.branch_id');
    expectSql('b.active');
    expectSql('for share of p, m, sp, b');
    expectSql("status = 'needs_review'");
    expectSql("'staff_or_branch_inactive'");
  });

  it('retains SECURITY DEFINER functions with an empty search path', () => {
    expect(migration.match(/security\s+definer/gi)).toHaveLength(2);
    expect(migration.match(/set\s+search_path\s*=\s*''/gi)).toHaveLength(2);
  });
});
