import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220125357_professional_verification_document_probe_trigger_acl_v1.sql',
  'utf8'
);

describe('professional verification document existence helper boundary', () => {
  it('makes the workflow trigger SECURITY DEFINER with an empty search path', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.guard_professional_verification_workflow()');
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain("SET search_path TO ''");
  });

  it('preserves document-required submission and admin-only review transitions', () => {
    expect(migration).toContain('private.professional_verification_has_documents(NEW.id)');
    expect(migration).toContain("OLD.status = 'not_submitted' AND NEW.status = 'submitted'");
    expect(migration).toContain("OLD.status = 'rejected' AND NEW.status = 'submitted'");
    expect(migration).toContain('Only platform administrators can change verification review status');
    expect(migration).toContain('Verification review metadata is controlled by platform administrators');
    expect(migration).toContain('Invalid verification review transition');
  });

  it('revokes direct execution of both trigger-only helper routines from API roles', () => {
    for (const role of ['PUBLIC', 'anon', 'authenticated', 'service_role']) {
      expect(migration).toContain(
        `REVOKE ALL ON FUNCTION private.professional_verification_has_documents(uuid) FROM ${role}`
      );
      expect(migration).toContain(
        `REVOKE ALL ON FUNCTION public.guard_professional_verification_workflow() FROM ${role}`
      );
    }
  });
});
