import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220124049_independent_booking_review_empty_search_path_v1.sql',
  'utf8'
);

describe('independent booking and review SECURITY DEFINER search paths', () => {
  it('sets an empty search path on all 14 schema-qualified functions', () => {
    const signatures = ["advance_independent_booking(uuid,text,text)","cancel_independent_booking(uuid,text)","confirm_independent_booking(uuid,text,uuid)","create_independent_booking_slot_hold(uuid,uuid,timestamp with time zone,text)","provider_reschedule_independent_booking(uuid,timestamp with time zone,text,text)","request_independent_booking_reschedule(uuid,timestamp with time zone,text)","respond_independent_booking(uuid,text,text)","respond_independent_booking_reschedule(uuid,text,text)","get_independent_review_moderation_queue(integer)","get_my_independent_review_eligibility()","is_platform_admin()","moderate_independent_appointment_review(uuid,text,text)","professional_verification_has_documents(uuid)","submit_independent_appointment_review(uuid,smallint,text)"];
    for (const signature of signatures) {
      expect(migration).toContain(`ALTER FUNCTION private.${signature} SET search_path TO ''`);
    }
    expect(migration.match(/SET search_path TO ''/g) ?? []).toHaveLength(14);
  });

  it('changes only function configuration, not business logic or execution grants', () => {
    expect(migration).not.toContain('CREATE OR REPLACE FUNCTION');
    expect(migration).not.toContain('REVOKE');
    expect(migration).not.toContain('GRANT');
    expect(migration).not.toContain('DROP FUNCTION');
  });
});
