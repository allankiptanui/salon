import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const component = readFileSync('components/independent-marketplace.tsx', 'utf8');
const migration = readFileSync('supabase/migrations/20261219190742_marketplace_discovery_delivery_sort_v1.sql', 'utf8');

describe('independent marketplace discovery', () => {
  it('uses the rate-limited discovery endpoint for initial and subsequent pages', () => {
    expect(component.match(/\/api\/marketplace\/public\/discovery/g)).toHaveLength(2);
    expect(component).not.toContain('search_independent_marketplace_discovery');
    expect(component).not.toContain("rpc('search_independent_marketplace_nearby'");
  });

  it('exposes only the supported studio and mobile delivery filters', () => {
    expect(component).toContain('<option value="studio">Studio / meeting point</option>');
    expect(component).toContain('<option value="mobile">Mobile / at your location</option>');
    expect(migration).toContain("p_delivery_mode not in ('studio','mobile')");
    expect(migration).toContain('p_delivery_mode=any(s.delivery_modes)');
  });

  it('delegates ordering and pagination to the database RPC', () => {
    expect(component).toContain('p_sort_by: sort');
    expect(component).toContain('p_offset: nextOffset');
    expect(migration).toContain("p_sort_by not in ('recommended','price_asc','price_desc','experience')");
    expect(migration).toContain('limit least(greatest(coalesce(p_limit,30),1),50)');
    expect(migration).toContain('offset greatest(coalesce(p_offset,0),0)');
  });

  it('filters both initial and subsequent pages through the date availability RPC', () => {
    expect(component.match(/\/api\/marketplace\/public\/availability/g)).toHaveLength(2);
    expect(component).not.toContain('preview_independent_marketplace_service_slots');
    expect(component).toContain("type=\"date\"");
    expect(component).toContain('p_date: availabilityDate');
    expect(component).toContain('p_service_ids: pageRows.map(row => row.service_id)');
  });

  it('does not compare unlike currencies as though they were one price scale', () => {
    expect(migration).toContain("case when p_sort_by='price_asc' then b.currency_code end asc");
    expect(migration).toContain("case when p_sort_by='price_desc' then b.currency_code end asc");
  });
});
