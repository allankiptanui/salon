import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn()
}));

vi.mock('@/lib/supabase/admin', () => ({
  admin: () => ({ rpc: mocks.rpc })
}));

import { rateLimit } from '../lib/rate-limit';

describe('shared database rate limiter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('uses the atomic database RPC with a hashed key and normalized window', async () => {
    expect(await rateLimit('professional-signup:email:abc', 5, 60 * 60_000)).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith('consume_rate_limit', {
      p_key: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_limit: 5,
      p_window_seconds: 3600
    });
  });

  it('returns the database decision when the limit is exhausted', async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    expect(await rateLimit('signup-ip-key', 20, 60_000)).toBe(false);
  });

  it('fails closed when the RPC returns an error', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'db_unavailable' } });
    expect(await rateLimit('signup-key', 5, 60_000)).toBe(false);
  });

  it('fails closed when the database client throws', async () => {
    mocks.rpc.mockRejectedValue(new Error('connection unavailable'));
    expect(await rateLimit('signup-key', 5, 60_000)).toBe(false);
  });

  it('rejects invalid limits and windows without contacting the database', async () => {
    expect(await rateLimit('signup-key', 0, 60_000)).toBe(false);
    expect(await rateLimit('signup-key', 5, 0)).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
