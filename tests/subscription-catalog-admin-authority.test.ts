import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const component = readFileSync('components/subscription-catalog-admin.tsx', 'utf8');

describe('ordinary admin subscription catalogue authority', () => {
  it('allows draft preparation without exposing activation or publication RPCs', () => {
    expect(component).toContain('admin_create_subscription_plan');
    expect(component).toContain('admin_create_subscription_plan_version');
    expect(component).toContain('admin_create_subscription_feature');
    expect(component).toContain('admin_set_subscription_plan_version_feature');
    expect(component).not.toContain('admin_set_subscription_plan_active');
    expect(component).not.toContain('admin_set_subscription_plan_version_sales');
    expect(component).not.toContain('setPlanActive');
    expect(component).not.toContain('setVersionSales');
  });

  it('shows plan and price publication state as read-only', () => {
    expect(component).toContain("plan.active?'Active':'Draft / inactive'");
    expect(component).toContain("v.sales_enabled?'Published · on sale':'Draft · unpublished'");
    expect(component).toContain('Only the platform owner can activate plans or publish price versions.');
  });
});


describe('catalogue draft feature workflow', () => {
  it('allows inactive feature definitions to be attached to unpublished versions', () => {
    expect(component).toContain('features[0]?.id');
    expect(component).not.toContain('feature.active');
    expect(component).toContain('unpublished price version');
  });
});
