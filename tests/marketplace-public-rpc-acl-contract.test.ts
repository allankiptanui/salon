import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  'supabase/migrations/20261228100000_marketplace_public_rpc_server_only_acl_v1.sql',
  'utf8'
);
const acceptance = readFileSync(
  'supabase/tests/marketplace_public_rpc_server_only_acceptance.sql',
  'utf8'
);
const service = readFileSync('lib/marketplace/public-reads.ts', 'utf8');
const marketplace = readFileSync('components/independent-marketplace.tsx', 'utf8');
const booking = readFileSync('components/independent-booking.tsx', 'utf8');
const profile = readFileSync('app/marketplace/professionals/[id]/page.tsx', 'utf8');

const activePublicRpcSignatures = [
  'public.search_independent_marketplace_discovery(',
  'public.search_independent_marketplace_nearby(',
  'public.preview_independent_marketplace_service_slots(',
  'public.get_independent_professional_public_profile(',
  'public.get_independent_professional_booking_options(',
  'public.get_independent_professional_reputation(',
  'public.get_independent_professional_reputations('
];
const retiredRpcSignatures = [
  'public.search_independent_marketplace(',
  'public.filter_independent_marketplace_available_services(',
  'private.search_independent_marketplace('
];

describe('Marketplace public RPC server-only boundary', () => {
  it('grants only the seven active public RPCs to service_role', () => {
    for (const signature of activePublicRpcSignatures) {
      expect(migration).toContain(`revoke all on function ${signature}`);
      expect(migration).toContain(`grant execute on function ${signature}`);
      expect(acceptance).toContain(`'${signature}`);
    }
    expect(migration).toContain('from public, anon, authenticated');
    expect(migration).toContain('to service_role');
  });

  it('fully revokes the three legacy public/private RPCs', () => {
    for (const signature of retiredRpcSignatures) {
      expect(migration).toContain(`revoke all on function ${signature}`);
      expect(acceptance).toContain(`'${signature}`);
    }
    expect(migration).toContain('from public, anon, authenticated, service_role');
  });

  it('preserves the five private SECURITY INVOKER dependencies for service_role only', () => {
    for (const name of [
      'private.search_independent_marketplace_nearby(',
      'private.get_independent_professional_public_profile(uuid)',
      'private.get_independent_professional_booking_options(uuid)',
      'private.get_independent_professional_reputation(uuid)',
      'private.get_independent_professional_reputations(uuid[])'
    ]) {
      expect(migration).toContain(`revoke all on function ${name}`);
      expect(migration).toContain(`grant execute on function ${name}`);
    }
    expect(migration).toContain('grant usage on schema private to service_role');
  });

  it('keeps browser reads on the shared server-side allowlist', () => {
    expect(service).toContain('import \'server-only\'');
    expect(service).toContain('const RPC_ALLOWLIST');
    expect(marketplace).toContain('/api/marketplace/public/discovery');
    expect(marketplace).toContain('/api/marketplace/public/availability');
    expect(marketplace).toContain('/api/marketplace/public/reputations');
    expect(marketplace).not.toContain('search_independent_marketplace_discovery');
    expect(marketplace).not.toContain('preview_independent_marketplace_service_slots');
    expect(booking).toContain('/api/marketplace/public/availability');
    expect(booking).not.toContain('preview_independent_marketplace_service_slots');
    expect(profile).toContain('readMarketplacePublic');
    expect(profile).not.toContain("db.rpc('get_independent_professional_");
  });
});
