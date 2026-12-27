import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireOwner: vi.fn(),
  rpc: vi.fn()
}));

vi.mock('@/lib/platform-owner', () => ({
  requirePlatformOwner: mocks.requireOwner
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ rpc: mocks.rpc }))
}));

import { patchPlatformGlobalSuspension } from '@/lib/platform-global-suspension';

const targetId = '00000000-0000-4000-8000-000000000002';

function request(body: unknown) {
  return new Request('http://localhost/api/platform-owner/global-suspension', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('platform-owner global account control', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOwner.mockResolvedValue(undefined);
    mocks.rpc.mockResolvedValue({
      data: { user_id: targetId, suspended: true, audit_event_id: 'audit-id' },
      error: null
    });
  });

  it('requires the platform-owner gate and calls the atomic request-bound RPC', async () => {
    const response = await patchPlatformGlobalSuspension(request({
      userId: targetId,
      suspended: true,
      reason: 'Confirmed platform policy violation.'
    }));
    expect(response.status).toBe(200);
    expect(mocks.requireOwner).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith('platform_owner_set_global_suspension', {
      p_user_id: targetId,
      p_suspended: true,
      p_reason: 'Confirmed platform policy violation.'
    });
  });

  it('rejects missing or short reasons before invoking the database', async () => {
    const response = await patchPlatformGlobalSuspension(request({
      userId: targetId,
      suspended: true,
      reason: 'short'
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('does not call the database when the owner gate rejects the request', async () => {
    mocks.requireOwner.mockRejectedValue(new Error('not-found'));
    await expect(patchPlatformGlobalSuspension(request({
      userId: targetId,
      suspended: true,
      reason: 'Confirmed platform policy violation.'
    }))).rejects.toThrow('not-found');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('maps protected-target denial to forbidden', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'platform_owner_principal_is_protected' }
    });
    const response = await patchPlatformGlobalSuspension(request({
      userId: targetId,
      suspended: true,
      reason: 'Confirmed platform policy violation.'
    }));
    expect(response.status).toBe(403);
  });
});
