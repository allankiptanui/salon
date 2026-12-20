import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220122059_independent_provider_active_profile_rls_storage_v1.sql',
  'utf8'
);

describe('independent provider active-profile RLS and Storage boundaries', () => {
  it('adds an authenticated-only active-profile predicate with an empty search path', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION private.is_active_profile()');
    expect(migration).toContain("SET search_path TO ''");
    expect(migration).toContain('p.suspended_at IS NULL');
    expect(migration).toContain('p.deleted_at IS NULL');
    expect(migration).toContain('FROM PUBLIC, anon, service_role');
    expect(migration).toContain('TO authenticated');
  });

  it('makes provider-account manager checks reject suspended and deleted profiles', () => {
    expect(migration).toContain('JOIN public.profiles p\\n      ON p.id = m.user_id');
    expect(migration).toContain("m.role IN ('owner', 'admin', 'manager')");
    expect(migration).toContain('a.provider_type = \'independent\'');
    expect(migration).toContain('AND p.suspended_at IS NULL');
    expect(migration).toContain('AND p.deleted_at IS NULL');
  });

  it('hardens all 20 independent-provider metadata policies without removing existing role and consent checks', () => {
    const policyNames = [
      'independent_services_manager_or_owner_delete',
      'independent_services_owner_update',
      'independent_services_owner_write',
      'professional_availability_rules_owner_delete',
      'professional_availability_rules_owner_update',
      'professional_availability_rules_owner_write',
      'professional_availability_exceptions_owner_delete',
      'professional_availability_exceptions_owner_update',
      'professional_availability_exceptions_owner_write',
      'professional_portfolio_owner_delete',
      'professional_portfolio_owner_insert',
      'professional_portfolio_update',
      'professional_profiles_self_insert',
      'professional_profiles_update',
      'professional_time_off_owner_insert',
      'professional_time_off_owner_or_manager_delete',
      'professional_verification_documents_owner_upload_metadata',
      'professional_verifications_owner_insert',
      'professional_verifications_read',
      'professional_verifications_update',
    ];
    for (const name of policyNames) expect(migration).toContain(`ALTER POLICY ${name}`);
    expect(policyNames).toHaveLength(20);
    expect(migration).toContain('consent_confirmed');
    expect(migration).toContain("status = 'pending'");
    expect(migration).toContain("status = 'not_submitted'");
    expect(migration).toContain('private.is_platform_admin()');
  });

  it('hardens all four private Storage write policies at the object-path boundary', () => {
    const names = [
      'professional_portfolio_member_delete',
      'professional_portfolio_member_update',
      'professional_portfolio_member_upload',
      'professional_verification_private_upload',
    ];
    for (const name of names) expect(migration).toContain(`ALTER POLICY ${name} ON storage.objects`);
    expect(names).toHaveLength(4);
    expect(migration).toContain("bucket_id = 'professional-portfolio'");
    expect(migration).toContain("bucket_id = 'professional-verification'");
    expect(migration).toContain('storage.foldername(objects.name)');
  });
});
