import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  rpc: vi.fn()
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mocks.rateLimit }));
vi.mock('@/lib/supabase/admin', () => ({ admin: () => ({ rpc: mocks.rpc }) }));

import { marketplaceClientKey, readMarketplacePublic } from '@/lib/marketplace/public-reads';

const key = '203.0.113.10';

describe('shared Marketplace public read boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue(true);
    mocks.rpc.mockResolvedValue({ data: [], error: null });
  });

  it('uses the trusted ingress address as the client identity', () => {
    const headers = new Headers({ 'x-vercel-forwarded-for': '203.0.113.10' });
    expect(marketplaceClientKey(headers)).toBe(key);
  });

  it('rejects malformed ingress addresses', () => {
    expect(marketplaceClientKey(new Headers({ 'x-forwarded-for': 'not-an-ip' }))).toBeNull();
  });

  it('rejects missing client identity instead of running an unmetered RPC', async () => {
    const result = await readMarketplacePublic('discovery', {}, null);
    expect(result).toEqual({ ok: false, status: 503, error: 'request_identity_unavailable' });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.rateLimit).not.toHaveBeenCalled();
  });

  it('validates discovery arguments before invoking the allowlisted RPC', async () => {
    const result = await readMarketplacePublic(db, 'discovery', {
      p_query: null, p_category: null, p_latitude: 91, p_longitude: null,
      p_radius_meters: 25_000, p_min_price_minor: null, p_max_price_minor: null,
      p_delivery_mode: null, p_sort_by: 'recommended', p_limit: 30, p_offset: 0
    }, key);
    expect(result).toEqual({ ok: false, status: 400, error: 'invalid_discovery_request' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('applies the shared limiter before the discovery RPC', async () => {
    const args = {
      p_query: 'braids', p_category: null, p_latitude: null, p_longitude: null,
      p_radius_meters: 25_000, p_min_price_minor: null, p_max_price_minor: null,
      p_delivery_mode: null, p_sort_by: 'recommended', p_limit: 30, p_offset: 0
    };
    const result = await readMarketplacePublic(db, 'discovery', args, key);
    expect(mocks.rateLimit).toHaveBeenCalledWith(
      `${key}:marketplace:public-read`, 120, 60_000
    );
    expect(mocks.rpc).toHaveBeenCalledWith('search_independent_marketplace_discovery', args);
    expect(result).toEqual({ ok: true, data: [] });
  });

  it('fails closed when the shared limiter denies the request', async () => {
    mocks.rateLimit.mockResolvedValue(false);
    const result = await readMarketplacePublic(db, 'availability', {
      p_date: '2026-12-28',
      p_service_ids: ['123e4567-e89b-42d3-a456-426614174000']
    }, key);
    expect(result).toEqual({ ok: false, status: 429, error: 'rate_limit_exceeded' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('caps batch reputation reads and calls only the reputation RPC', async () => {
    const ids = Array.from({ length: 101 }, (_, i) =>
      `123e4567-e89b-42d3-a456-${String(i).padStart(12, '0')}`
    );
    const result = await readMarketplacePublic(db, 'reputations', {
      p_professional_profile_ids: ids
    }, key);
    expect(result).toEqual({ ok: false, status: 400, error: 'invalid_reputation_request' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('loads the professional page through the three fixed RPCs under one limiter decision', async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: name === 'get_independent_professional_public_profile' ? { display_name: 'Test' } : {},
      error: null
    }));
    const result = await readMarketplacePublic(db, 'professional-profile', {
      p_professional_profile_id: '123e4567-e89b-42d3-a456-426614174000'
    }, key);
    expect(mocks.rateLimit).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    expect(mocks.rpc).toHaveBeenCalledWith('get_independent_professional_public_profile', {
      p_professional_profile_id: '123e4567-e89b-42d3-a456-426614174000'
    });
    expect(mocks.rpc).toHaveBeenCalledWith('get_independent_professional_booking_options', {
      p_professional_profile_id: '123e4567-e89b-42d3-a456-426614174000'
    });
    expect(mocks.rpc).toHaveBeenCalledWith('get_independent_professional_reputation', {
      p_professional_profile_id: '123e4567-e89b-42d3-a456-426614174000'
    });
    expect(result.ok).toBe(true);
  });
});
