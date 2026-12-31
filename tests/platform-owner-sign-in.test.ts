import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('platform owner sign in', () => {
  it('asks the owner for the second factor from any sign-in form', () => {
    const form = read('components/auth-form.tsx');
    expect(form).toContain("fetch('/api/platform-owner/status'");
    expect(form).toContain("destination.current = '/platform-owner'");
  });

  it('sends an owner without a second factor back to sign in instead of a 404', () => {
    const gate = read('lib/platform-owner.ts');
    const afterOwnerCheck = gate.slice(gate.lastIndexOf('notFound();'));
    expect(afterOwnerCheck).toContain("claims?.aal !== 'aal2'");
    expect(afterOwnerCheck).toContain("redirect('/login?next=/platform-owner')");
  });

  it('keeps owner sessions refreshed and remembers the page asked for', () => {
    expect(read('middleware.ts')).toContain("'/platform-owner/:path*'");
  });

  it('reports ownership only for the verified caller', () => {
    const route = read('app/api/platform-owner/status/route.ts');
    expect(route).toContain('auth.getClaims()');
    expect(route).not.toContain('request');
  });
});
