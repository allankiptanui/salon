import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() })
}));

vi.mock('@/lib/supabase/browser', () => ({
  createClient: vi.fn()
}));

import { SubscriptionCatalogAdmin } from '@/components/subscription-catalog-admin';

const plans = [{
  id: 'plan-1',
  plan_code: 'independent_starter',
  plan_name: 'Independent Starter',
  audience: 'independent',
  description: null,
  active: false
}];

const draftVersion = {
  id: 'version-draft',
  plan_id: 'plan-1',
  version_number: 1,
  billing_interval: 'monthly',
  currency_code: 'KES',
  amount_minor: 100000,
  trial_days: 0,
  sales_enabled: false,
  sales_starts_at: '2026-12-23T00:00:00.000Z',
  sales_ends_at: null
};

const activeFeature = {
  id: 'feature-active',
  feature_key: 'booking.monthly_limit',
  feature_name: 'Monthly booking limit',
  value_type: 'integer',
  description: null,
  active: true
};

const inactiveFeature = {
  id: 'feature-inactive',
  feature_key: 'marketplace.priority_listing',
  feature_name: 'Priority listing',
  value_type: 'boolean',
  description: null,
  active: false
};

function renderCatalog(versions = [draftVersion]) {
  return renderToStaticMarkup(createElement(SubscriptionCatalogAdmin, {
    plans,
    versions,
    features: [activeFeature, inactiveFeature],
    featureLinks: [],
    events: []
  }));
}

describe('subscription catalogue editor UI', () => {
  it('offers inactive feature definitions for unpublished versions and labels them draft-only', () => {
    const html = renderCatalog();

    expect(html).toContain('Monthly booking limit · integer');
    expect(html).toContain('Priority listing · boolean · inactive (draft only)');
    expect(html).toContain('Assign entitlement to a price version');
  });

  it('does not expose price or trial-term entry controls to catalogue editors', () => {
    const html = renderCatalog();

    expect(html).toContain('Price-setting authority');
    expect(html).toContain('The Lilland platform owner alone creates each price version');
    expect(html).not.toContain('Price (KES)');
    expect(html).not.toContain('Trial days');
    expect(html).not.toContain('Create unpublished price');
  });

  it('does not show entitlement assignment when there is no unpublished version', () => {
    const publishedVersion = { ...draftVersion, id: 'version-live', sales_enabled: true };
    const html = renderCatalog([publishedVersion]);

    expect(html).not.toContain('Assign entitlement to a price version');
    expect(html).not.toContain('Save entitlement');
  });
});
