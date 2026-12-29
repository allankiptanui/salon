import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const route = readFileSync('app/api/marketplace/public/discovery/route.ts', 'utf8');
const reads = readFileSync('lib/marketplace/public-reads.ts', 'utf8');
const discovery = readFileSync('supabase/migrations/20261219190742_marketplace_discovery_delivery_sort_v1.sql', 'utf8');
const reputation = readFileSync('supabase/migrations/20261227182228_independent_reputation_provider_eligibility_v1.sql', 'utf8');
const acl = readFileSync('supabase/migrations/20261229100310_marketplace_public_rpc_server_only_acl_v1.sql', 'utf8');
const acceptance = readFileSync('supabase/tests/marketplace_discovery_suspension_guard_acceptance.sql', 'utf8');

describe('Marketplace server-side discovery acceptance contract', () => {
  it('keeps the anonymous browser entry point on the bounded Next.js route', () => {
    expect(route).toContain("readMarketplacePublic('discovery'");
    expect(route).toContain("raw.length > 12_288");
    expect(route).toContain("Cache-Control': 'private, no-store, max-age=0'");
    expect(route).not.toContain('.rpc(');
  });

  it('keeps privileged RPC calls behind a server-only fixed allowlist', () => {
    expect(reads).toContain("import 'server-only'");
    expect(reads).toContain("discovery: 'search_independent_marketplace_discovery'");
    expect(reads).toContain('admin().rpc(name, args)');
    expect(reads).toContain('request_identity_unavailable');
    expect(reads).toContain('rate_limit_exceeded');
    expect(reads).toContain('p_radius_meters: z.number().int().min(5_000).max(100_000)');
    expect(reads).toContain('p_limit: z.literal(30)');
    expect(reads).not.toContain('input as Record<string, unknown>');
  });

  it('preserves bounded discovery filters and database-side sorting/pagination', () => {
    expect(discovery).toContain("p_delivery_mode not in ('studio','mobile')");
    expect(discovery).toContain("p_sort_by not in ('recommended','price_asc','price_desc','experience')");
    expect(discovery).toContain('limit least(greatest(coalesce(p_limit,30),1),50)');
    expect(discovery).toContain('offset greatest(coalesce(p_offset,0),0)');
  });

  it('aligns public reputation with active independent provider and published service eligibility', () => {
    expect(reputation).toContain("pa.provider_type = 'independent'");
    expect(reputation).toContain("pa.status = 'active'");
    expect(reputation).toContain('s.active = true');
    expect(reputation).toContain("s.publication_status = 'published'");
    expect(reputation).toContain("r.status = 'published'");
    expect(reputation).toContain("a.status = 'completed'");
  });

  it('revokes direct browser RPC execution and retains service-role execution', () => {
    expect(acl).toContain('from public, anon, authenticated');
    expect(acl).toContain('to service_role');
    expect(acceptance).toContain("has_function_privilege('anon', v_signature, 'EXECUTE')");
    expect(acceptance).toContain("has_function_privilege('authenticated', v_signature, 'EXECUTE')");
    expect(acceptance).toContain("has_function_privilege('service_role', v_signature, 'EXECUTE')");
    expect(acceptance).not.toContain("NOT has_function_privilege('anon'");
  });
});
