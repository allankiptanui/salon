import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220121116_subscription_financial_writer_parent_lock_v1.sql',
  'utf8'
);
const normalizedMigration = migration.replace(/\s+/g, ' ').toLowerCase();
const expectSql = (fragment: string) => {
  expect(normalizedMigration).toContain(fragment.replace(/\s+/g, ' ').toLowerCase());
};

describe('subscription financial writer parent-row serialization', () => {
  it('locks the parent invoice while validating draft invoice lines', () => {
    expectSql('public.subscription_invoice_line_draft_guard()');
    expectSql("v_status <> 'draft'");
    expectSql('AND i.provider_account_id = NEW.provider_account_id\n  FOR UPDATE');
  });

  it('locks the parent invoice while validating payments and copying currency', () => {
    expectSql('public.subscription_payment_invoice_guard()');
    expectSql("v_invoice_status <> 'open'");
    expectSql('SELECT i.currency_code, i.status');
    expectSql('NEW.currency_code := v_currency');
    expect(normalizedMigration.match(/for update/g) ?? []).toHaveLength(3);
  });

  it('serializes subscription creation with provider, plan and price-version changes', () => {
    expectSql('FOR SHARE OF pa, pv, sp');
    expectSql('AND sp.active');
    expectSql('AND pv.sales_enabled');
    expectSql('pv.sales_starts_at <= now()');
  });

  it('serializes draft feature edits against price publication', () => {
    expectSql('FROM public.subscription_plan_versions pv');
    expectSql('WHERE pv.id = p_plan_version_id\n  FOR UPDATE');
    expectSql('IF NOT FOUND OR v_sales_enabled THEN');
    expectSql('private.is_platform_admin()');
  });
});
