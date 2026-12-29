import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const directory = readFileSync('components/platform-owner/global-account-directory.tsx', 'utf8');
const page = readFileSync('app/platform-owner/accounts/page.tsx', 'utf8');
const suspension = readFileSync('lib/platform-global-suspension.ts', 'utf8');

describe('Platform Owner global account directory', () => {
  it('keeps the directory behind the owner gate and bounds its server result', () => {
    expect(page).toContain('await requirePlatformOwner()');
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(page.indexOf("from('profiles')"));
    expect(page).toContain(".is('deleted_at', null)");
    expect(page).toContain('.limit(500)');
    expect(page).toContain('.filter(profile => profile.id !== userId)');
  });

  it('makes the loaded-result search and pagination boundary explicit', () => {
    expect(directory).toContain('const PAGE_SIZE = 12');
    expect(directory).toContain('Name, email, phone, role or account ID');
    expect(directory).toContain('Search, sorting and pagination operate only on that loaded result');
    expect(directory).toContain('this is not an unbounded identity search');
  });

  it('keeps global authentication controls separate from Salon membership and branch data', () => {
    expect(directory).toContain('/api/platform-owner/global-suspension');
    expect(directory).toContain('Salon memberships and branch assignments are not queried or changed here');
    expect(directory).toContain('Salon membership status, branch assignments, bookings and billing records are not loaded here');
    expect(directory).not.toContain(".from('memberships')");
    expect(directory).not.toContain(".from('branches')");
  });

  it('retains reason validation, the owner gate and audited database operation', () => {
    expect(directory).toContain('reason.trim().length < 12');
    expect(suspension).toContain('await requirePlatformOwner()');
    expect(suspension).toContain("db.rpc('platform_owner_set_global_suspension'");
    expect(suspension).toContain('z.string().trim().min(12).max(1000)');
  });

  it('provides accessible desktop and mobile directory patterns', () => {
    expect(directory).toContain('<caption className="sr-only">');
    expect(directory).toContain('aria-label="Account directory pagination"');
    expect(directory).toContain('md:hidden');
    expect(directory).toContain('htmlFor="global-account-search"');
    expect(directory).toContain('label htmlFor="global-access-reason"');
  });
});
