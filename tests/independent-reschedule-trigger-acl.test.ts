import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220123144_independent_reschedule_trigger_acl_hardening_v1.sql',
  'utf8'
);

describe('independent reschedule cleanup trigger execution boundary', () => {
  it('restricts trigger function execution to the trusted service role', () => {
    expect(migration).toContain('REVOKE ALL ON FUNCTION private.release_pending_independent_reschedules() FROM PUBLIC, anon, authenticated');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION private.release_pending_independent_reschedules() TO service_role');
  });

  it('uses an empty search path and preserves the pending-hold cleanup behavior', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain("SET search_path TO ''");
    expect(migration).toContain("NEW.status <> 'confirmed'");
    expect(migration).toContain("SET status = 'cancelled'");
    expect(migration).toContain('public.independent_appointment_slot_holds');
    expect(migration).toContain('public.independent_booking_reschedule_requests');
    expect(migration).toContain('RETURN NEW');
  });
});
