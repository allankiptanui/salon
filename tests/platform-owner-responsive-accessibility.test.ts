import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const shell = readFileSync('components/platform-owner/platform-owner-shell.tsx', 'utf8');
const directory = readFileSync('components/platform-owner/global-account-directory.tsx', 'utf8');
const audit = readFileSync('components/platform-owner/platform-security-audit-explorer.tsx', 'utf8');
const subscriptions = readFileSync('app/platform-owner/subscriptions/page.tsx', 'utf8');
const subscriptionControls = readFileSync('app/platform-owner/owner-subscription-management-controls.tsx', 'utf8');
const featurePolicy = readFileSync('app/platform-owner/owner-feature-policy-controls.tsx', 'utf8');
const inventory = readFileSync('app/app/[role]/inventory/page.tsx', 'utf8');

describe('Platform Owner and inventory responsive accessibility', () => {
  it('provides labelled mobile navigation, current-page state and a skip link', () => {
    expect(shell).toContain('aria-label="Platform Owner navigation"');
    expect(shell).toContain('aria-current={active ? \'page\' : undefined}');
    expect(shell).toContain('href="#platform-main"');
    expect(shell).toContain('variant="drawer"');
    expect(shell).toContain('h-11 w-11');
  });

  it('keeps account search, responsive alternatives and pagination accessible', () => {
    expect(directory).toContain('htmlFor="global-account-search"');
    expect(directory).toContain('<caption className="sr-only">');
    expect(directory).toContain('aria-label="Account directory pagination"');
    expect(directory).toContain('md:hidden');
    expect(directory).toContain('h-11 w-11');
    expect(directory).toContain('min-h-11');
  });

  it('keeps audit disclosure controls keyboard-operable and touch friendly', () => {
    expect(audit).toContain('aria-expanded={expanded === event.id}');
    expect(audit).toContain('aria-controls=');
    expect(audit).toContain('min-h-11');
    expect(audit).toContain('md:hidden');
  });

  it('raises compact subscription and feature-policy actions to 44px', () => {
    expect(subscriptionControls).toContain('btn-sm min-h-11');
    expect(featurePolicy).toContain('btn-sm min-h-11');
    expect(subscriptions).toContain('min-h-11 shrink-0');
  });

  it('keeps inventory workspace navigation scrollable and touch friendly', () => {
    expect(inventory).toContain('aria-label="Inventory workspaces"');
    expect(inventory).toContain('min-h-11 shrink-0');
    expect(inventory).toContain('overflow-x-auto');
    expect(inventory).toContain('sticky top-16');
  });
});
