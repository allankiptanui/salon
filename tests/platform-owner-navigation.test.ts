import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const layout = readFileSync('app/app/[role]/layout.tsx', 'utf8');
const sidebar = readFileSync('components/shell/sidebar.tsx', 'utf8');
const shell = readFileSync('components/shell/shell.tsx', 'utf8');

describe('platform-owner navigation', () => {
  it('derives the navigation flag from the database owner registry for admins only', () => {
    expect(layout).toContain("db.rpc('is_platform_owner', { p_user_id: s.userId })");
    expect(layout).toContain("role === 'admin'");
    expect(layout).toContain(': { data: false };');
    expect(layout).toContain('ownerAccess={ownerAccess === true}');
  });

  it('links directly to the platform-owner route in desktop and mobile navigation', () => {
    expect(sidebar).toContain('href="/platform-owner"');
    expect(sidebar).toContain('<OwnerLink ownerAccess={ownerAccess} collapsed={collapsed} />');
    expect(sidebar).toContain('<OwnerLink ownerAccess={ownerAccess} onNavigate={() => setOpen(false)} />');
  });

  it('passes the owner-only navigation state through the application shell', () => {
    expect(shell).toContain('ownerAccess?: boolean');
    expect(shell).toContain('ownerAccess={ownerAccess}');
  });
});
