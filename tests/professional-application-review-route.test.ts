import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireCapability: vi.fn(),
  rpc: vi.fn()
}));

vi.mock('@/lib/platform-capabilities', () => ({
  requirePlatformCapability: mocks.requireCapability
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ rpc: mocks.rpc }))
}));

import { POST } from '../app/api/admin/marketplace/applications/[applicationId]/route';

const applicationId = '00000000-0000-4000-8000-000000000001';

function request(body: unknown) {
  return new Request('http://localhost/api/admin/marketplace/applications/' + applicationId, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('professional application review endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireCapability.mockResolvedValue({ userId: 'moderator-user' });
    mocks.rpc.mockResolvedValue({
      data: { application_id: applicationId, application_status: 'changes_requested' },
      error: null
    });
  });

  it('requires the Marketplace moderator capability, not Salon administrator membership', async () => {
    const response = await POST(request({ decision: 'approve' }), {
      params: Promise.resolve({ applicationId })
    });
    expect(response.status).toBe(200);
    expect(mocks.requireCapability).toHaveBeenCalledWith('marketplace_moderator');
    expect(mocks.rpc).toHaveBeenCalledWith('review_professional_application', {
      p_application_id: applicationId,
      p_decision: 'approve',
      p_reviewer_note: null
    });
  });

  it('does not call the review RPC when the capability gate rejects the caller', async () => {
    mocks.requireCapability.mockRejectedValue(new Error('not-found'));
    await expect(POST(request({ decision: 'approve' }), {
      params: Promise.resolve({ applicationId })
    })).rejects.toThrow('not-found');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires reviewer feedback for request-changes and rejection decisions', async () => {
    for (const decision of ['request_changes', 'reject'] as const) {
      const response = await POST(request({ decision, reviewer_note: 'no' }), {
        params: Promise.resolve({ applicationId })
      });
      expect(response.status).toBe(400);
    }
    expect(mocks.requireCapability).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('accepts decisions through the atomic database review RPC', async () => {
    for (const [decision, note, expectedStatus] of [
      ['approve', '', 'approved'],
      ['request_changes', 'Please add a clear studio address.', 'changes_requested'],
      ['reject', 'Credentials could not be verified.', 'rejected']
    ] as const) {
      mocks.rpc.mockResolvedValueOnce({
        data: { application_id: applicationId, application_status: expectedStatus },
        error: null
      });
      const response = await POST(request({ decision, reviewer_note: note }), {
        params: Promise.resolve({ applicationId })
      });
      expect(response.status).toBe(200);
      expect((await response.json()).application.application_status).toBe(expectedStatus);
    }
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
  });

  it('rejects malformed application IDs and invalid decisions before authorization', async () => {
    const invalidId = await POST(request({ decision: 'approve' }), {
      params: Promise.resolve({ applicationId: 'not-a-uuid' })
    });
    const invalidDecision = await POST(request({ decision: 'publish' }), {
      params: Promise.resolve({ applicationId })
    });
    expect(invalidId.status).toBe(400);
    expect(invalidDecision.status).toBe(400);
    expect(mocks.requireCapability).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns a conflict when the database rejects a stale lifecycle transition', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'professional_application_not_awaiting_review' }
    });
    const response = await POST(request({ decision: 'approve' }), {
      params: Promise.resolve({ applicationId })
    });
    expect(response.status).toBe(409);
  });
});
