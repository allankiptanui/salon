import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  adminMaybeSingle: vi.fn(),
  adminEq: vi.fn(),
  adminSelect: vi.fn(),
  adminFrom: vi.fn()
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }))
}));

vi.mock('@/lib/supabase/admin', () => ({
  admin: vi.fn(() => ({ from: mocks.adminFrom }))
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
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'admin-user' } }, error: null });
    mocks.adminFrom.mockReturnValue({ select: mocks.adminSelect });
    mocks.adminSelect.mockReturnValue({ eq: mocks.adminEq });
    mocks.adminEq.mockReturnValue({ maybeSingle: mocks.adminMaybeSingle });
    mocks.adminMaybeSingle.mockResolvedValue({
      data: { role: 'admin', suspended_at: null, deleted_at: null }, error: null
    });
    mocks.rpc.mockResolvedValue({
      data: { application_id: applicationId, application_status: 'changes_requested' }, error: null
    });
  });

  it('rejects unauthenticated requests', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const response = await POST(request({ decision: 'approve' }), { params: Promise.resolve({ applicationId }) });
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects non-administrator accounts', async () => {
    mocks.adminMaybeSingle.mockResolvedValue({ data: { role: 'manager', suspended_at: null, deleted_at: null }, error: null });
    const response = await POST(request({ decision: 'approve' }), { params: Promise.resolve({ applicationId }) });
    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires a reviewer note for request-changes decisions', async () => {
    const response = await POST(request({ decision: 'request_changes', reviewer_note: 'no' }), { params: Promise.resolve({ applicationId }) });
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('calls the atomic review RPC for an active administrator', async () => {
    const response = await POST(request({ decision: 'request_changes', reviewer_note: 'Please add a clear studio address.' }), {
      params: Promise.resolve({ applicationId })
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.application.application_status).toBe('changes_requested');
    expect(mocks.rpc).toHaveBeenCalledWith('review_professional_application', {
      p_application_id: applicationId,
      p_decision: 'request_changes',
      p_reviewer_note: 'Please add a clear studio address.'
    });
  });

  it('accepts approval and final rejection decisions through the same atomic RPC', async () => {
    for (const [decision, note, expectedStatus] of [
      ['approve', '', 'approved'],
      ['reject', 'Credentials could not be verified.', 'rejected']
    ] as const) {
      mocks.rpc.mockResolvedValueOnce({
        data: { application_id: applicationId, application_status: expectedStatus }, error: null
      });
      const response = await POST(request({ decision, reviewer_note: note }), {
        params: Promise.resolve({ applicationId })
      });
      expect(response.status).toBe(200);
      expect((await response.json()).application.application_status).toBe(expectedStatus);
    }
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'review_professional_application', {
      p_application_id: applicationId, p_decision: 'approve', p_reviewer_note: null
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'review_professional_application', {
      p_application_id: applicationId, p_decision: 'reject', p_reviewer_note: 'Credentials could not be verified.'
    });
  });

  it('rejects malformed application IDs and invalid decisions before authentication work', async () => {
    const invalidId = await POST(request({ decision: 'approve' }), {
      params: Promise.resolve({ applicationId: 'not-a-uuid' })
    });
    const invalidDecision = await POST(request({ decision: 'publish' }), {
      params: Promise.resolve({ applicationId })
    });
    expect(invalidId.status).toBe(400);
    expect(invalidDecision.status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects suspended and deleted administrator accounts', async () => {
    for (const actor of [
      { role: 'admin', suspended_at: '2026-12-19T10:00:00Z', deleted_at: null },
      { role: 'admin', suspended_at: null, deleted_at: '2026-12-19T10:00:00Z' }
    ]) {
      mocks.adminMaybeSingle.mockResolvedValueOnce({ data: actor, error: null });
      const response = await POST(request({ decision: 'approve' }), {
        params: Promise.resolve({ applicationId })
      });
      expect(response.status).toBe(403);
    }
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
    expect((await response.json()).error).toContain('not accepted');
  });
});
