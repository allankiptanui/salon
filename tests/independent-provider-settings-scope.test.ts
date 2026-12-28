import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220125725_independent_provider_settings_manager_scope_v1.sql',
  'utf8'
);
const page = readFileSync('app/provider/settings/page.tsx', 'utf8');
const component = readFileSync('components/independent-provider-settings.tsx', 'utf8');

describe('independent provider-wide settings authorization', () => {
  it('delegates provider-wide settings authority to owner/admin/manager membership checks', () => {
    expect(migration).toContain('private.provider_account_can_manage_professionals(p_provider_account_id)');
    expect(migration).not.toContain('professional_profiles');
    expect(migration).not.toContain('pp.user_id');
  });

  it('loads provider-wide settings only for provider managers', () => {
    expect(page).toContain("['owner','admin','manager'].includes(account.role)");
    expect(page).toContain('const settingsQuery=canManageProviderSettings');
    expect(page).toContain('canManageProviderSettings={canManageProviderSettings}');
  });

  it('hides shared location, service-area and delivery controls from assistants while preserving personal availability', () => {
    expect(component).toContain('{canManageProviderSettings ? (');
    expect(component).toContain('Only the provider owner, administrator or manager can manage shared locations');
    expect(component).toContain('Time off');
    expect(component).toContain('Weekly availability');
    expect(component).toContain('Date exceptions');
  });
});
