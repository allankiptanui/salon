import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220121116_subscription_financial_writer_parent_lock_v1.sql',
  'utf8'
);

describe('subscription financial writer parent-row serialization', () => {
  it('locks the parent invoice while validating draft invoice lines', () => {
    expect(migration).toContain('public.subscription_invoice_line_draft_guard()');
    expect(migration).toContain("v_status <> 'draft'");
    expect(migration).toContain('AND i.provider_account_id = NEW.provider_account_id\n  FOR UPDATE');
  });

  it('locks the parent invoice while validating payments and copying currency', () => {
    expect(migration).toContain('public.subscription_payment_invoice_guard()');
    expect(migration).toContain("v_invoice_status <> 'open'");
    expect(migration).toContain('SELECT i.currency_code, i.status');
    expect(migration).toContain('NEW.currency_code := v_currency');
    expect(migration.match(/FOR UPDATE/g) ?? []).toHaveLength(3);
  });

  it('serializes subscription creation with provider, plan and price-version changes', () => {
    expect(migration).toContain('FOR SHARE OF pa, pv, sp');
    expect(migration).toContain('AND sp.active');
    expect(migration).toContain('AND pv.sales_enabled');
    expect(migration).toContain('pv.sales_starts_at <= now()');
  });

  it('serializes draft feature edits against price publication', () => {
    expect(migration).toContain('FROM public.subscription_plan_versions pv');
    expect(migration).toContain('WHERE pv.id = p_plan_version_id\n  FOR UPDATE');
    expect(migration).toContain('IF NOT FOUND OR v_sales_enabled THEN');
    expect(migration).toContain('private.is_platform_admin()');
  });
});
