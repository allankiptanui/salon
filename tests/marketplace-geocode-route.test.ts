import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  profileMaybeSingle: vi.fn(),
  rateLimit: vi.fn()
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getClaims: mocks.getClaims } }))
}));
vi.mock('@/lib/supabase/admin', () => ({
  admin: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: mocks.profileMaybeSingle
        }))
      }))
    }))
  }))
}));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: mocks.rateLimit
}));

import { POST } from '../app/api/marketplace/geocode/route';

function request(body: unknown) {
  return new Request('http://localhost/api/marketplace/geocode', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('Marketplace geocoding endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_MAPS_API_KEY = 'test-key';
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: 'active-user' } }, error: null });
    mocks.profileMaybeSingle.mockResolvedValue({
      data: { suspended_at: null, deleted_at: null },
      error: null
    });
    mocks.rateLimit.mockResolvedValue(true);
  });

  it('requires an authenticated active account before geocoding', async () => {
    mocks.getClaims.mockResolvedValue({ data: { claims: {} }, error: null });
    const response = await POST(request({ address: 'Nairobi, Kenya' }));
    expect(response.status).toBe(401);
    expect(mocks.rateLimit).not.toHaveBeenCalled();
  });

  it('rejects globally suspended accounts', async () => {
    mocks.profileMaybeSingle.mockResolvedValue({
      data: { suspended_at: '2026-12-23T10:00:00Z', deleted_at: null },
      error: null
    });
    const response = await POST(request({ address: 'Nairobi, Kenya' }));
    expect(response.status).toBe(403);
    expect(mocks.rateLimit).not.toHaveBeenCalled();
  });

  it('applies a shared per-account rate limit', async () => {
    mocks.rateLimit.mockResolvedValue(false);
    const response = await POST(request({ address: 'Nairobi, Kenya' }));
    expect(response.status).toBe(429);
    expect(mocks.rateLimit).toHaveBeenCalledWith('active-user:marketplace:geocode', 20, 60_000);
  });

  it('rejects oversized and malformed addresses after authentication', async () => {
    const oversized = await POST(new Request('http://localhost/api/marketplace/geocode', {
      method: 'POST',
      body: JSON.stringify({ address: 'x'.repeat(5000) })
    }));
    const invalid = await POST(request({ address: 'x' }));
    expect(oversized.status).toBe(413);
    expect(invalid.status).toBe(400);
  });
});
