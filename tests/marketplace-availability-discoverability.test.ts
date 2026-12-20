import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220122519_marketplace_availability_filter_discoverability_guard_v1.sql',
  'utf8'
);

describe('public marketplace availability respects discoverability', () => {
  it('requires discoverable published profiles and active independent providers', () => {
    expect(migration).toContain("p.publication_status = 'published'");
    expect(migration).toContain('p.discoverable = true');
    expect(migration).toContain("a.provider_type = 'independent'");
    expect(migration).toContain("a.status = 'active'");
    expect(migration).toContain('s.active');
    expect(migration).toContain("s.publication_status = 'published'");
  });

  it('retains bounded public availability requests and the shared private slot engine', () => {
    expect(migration).toContain('cardinality(p_service_ids) > 50');
    expect(migration).toContain('p_date > current_date + 366');
    expect(migration).toContain('private.compute_independent_booking_slots_core');
    expect(migration).toContain('RETURNS TABLE(service_id uuid)');
  });

  it('preserves the public function security-definer and empty search path boundary', () => {
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain("SET search_path TO ''");
  });
});
