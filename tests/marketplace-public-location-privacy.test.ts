import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220123335_marketplace_public_location_only_search_v1.sql',
  'utf8'
);

describe('marketplace search uses only public provider location signals', () => {
  it('requires public studio/meeting-point locations for regional search in both search functions', () => {
    expect(migration.match(/AND pl\.active AND pl\.is_public/g)?.length).toBeGreaterThanOrEqual(2);
    expect(migration).toContain("pl.location_type IN ('independent_studio', 'meeting_point')");
    expect(migration).toContain('pl.region_id IN (SELECT id FROM selected_regions)');
    expect(migration).toContain("psa.active AND psa.area_type = 'region'");
  });

  it('uses only explicitly public exact-address coordinates for proximity ranking', () => {
    const rankStart = migration.indexOf('SELECT min(distance.distance_meters)');
    const rankEnd = migration.indexOf(') END AS nearest_public_or_service_origin_meters', rankStart);
    expect(rankStart).toBeGreaterThan(-1);
    expect(rankEnd).toBeGreaterThan(rankStart);
    const ranking = migration.slice(rankStart, rankEnd);
    expect(ranking).toContain('pl.is_public');
    expect(ranking).toContain("pl.exact_address_visibility = 'public'");
    expect(ranking).toContain("pl.location_type IN ('independent_studio', 'meeting_point')");
    expect(ranking).not.toContain('provider_service_areas');
  });

  it('preserves explicitly configured mobile service-area eligibility and public output filtering', () => {
    expect(migration).toContain("psa.area_type = 'radius'");
    expect(migration).toContain('origin.geog IS NOT NULL');
    expect(migration).toContain('pl.active AND pl.is_public');
    expect(migration).toContain("pl.location_type IN ('independent_studio', 'meeting_point')");
    expect(migration).toContain('LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)');
  });

  it('keeps both search functions SECURITY DEFINER with empty search paths', () => {
    expect(migration.match(/SECURITY DEFINER/g) ?? []).toHaveLength(2);
    expect(migration.match(/SET search_path TO ''/g) ?? []).toHaveLength(2);
  });
});
