import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  is: vi.fn(),
  maybeSingle: vi.fn()
}));

vi.mock('@/lib/api', () => ({
  ok: (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status, headers: { 'content-type': 'application/json' } }),
  fail: (status: number, code: string, message: string) => new Response(JSON.stringify({ error: { code, message } }), { status, headers: { 'content-type': 'application/json' } })
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: mocks.from
  }))
}));

import { POST } from '../app/api/v1/professionals/setup/route';

function request(body: unknown) {
  return new Request('http://localhost/api/v1/professionals/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('professional setup API authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'user-1', email_confirmed_at: '2026-12-19T10:00:00Z' } },
      error: null
    });
    mocks.rpc.mockResolvedValue({ data: 'provider-1', error: null });
    const chain = { select: mocks.select, eq: mocks.eq, is: mocks.is, maybeSingle: mocks.maybeSingle };
    mocks.select.mockReturnValue(chain);
    mocks.eq.mockReturnValue(chain);
    mocks.is.mockReturnValue(chain);
    mocks.maybeSingle.mockResolvedValue({ data: { id: 'membership-1' }, error: null });
    mocks.from.mockReturnValue(chain);
  });

  it('rejects unauthenticated requests', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const response = await POST(request({ action: 'create_account', account_name: 'Amina Studio' }));
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires confirmed email before provider setup', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'user-1', email_confirmed_at: null } },
      error: null
    });
    const response = await POST(request({ action: 'create_account', account_name: 'Amina Studio' }));
    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('creates provider accounts through the authenticated database function', async () => {
    const response = await POST(request({ action: 'create_account', account_name: 'Amina Studio' }));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.data.provider_account_id).toBe('provider-1');
    expect(mocks.rpc).toHaveBeenCalledWith('create_independent_provider_account', {
      p_account_name: 'Amina Studio'
    });
  });

  it('refreshes progress through the authenticated atomic database function', async () => {
    const application = {
      id: 'application-1',
      application_status: 'draft',
      current_section: 'services',
      sections: [{ section_key: 'services', section_status: 'completed', completed_at: null }]
    };
    mocks.rpc.mockResolvedValue({ data: application, error: null });
    const response = await POST(request({
      action: 'refresh_progress',
      provider_account_id: '00000000-0000-4000-8000-000000000001'
    }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.application).toEqual(application);
    expect(mocks.rpc).toHaveBeenCalledWith('sync_professional_application_progress', {
      p_provider_account_id: '00000000-0000-4000-8000-000000000001'
    });
  });

  it('does not report a successful progress refresh when the atomic RPC fails', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'provider_access_denied' }
    });
    const response = await POST(request({
      action: 'refresh_progress',
      provider_account_id: '00000000-0000-4000-8000-000000000001'
    }));
    const body = await response.json();
    expect(response.status).toBe(403);
    expect(body.error.code).toBe('provider_access_denied');
  });

  it('does not write a profile when the caller is not an active owner', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    const response = await POST(request({
      action: 'save_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      display_name: 'Amina',
      headline: null,
      bio: null,
      years_experience: 5
    }));
    expect(response.status).toBe(403);
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it('submits applications through the atomic database workflow after checking profile ownership', async () => {
    mocks.rpc.mockResolvedValue({ data: { application_id: 'application-1', application_status: 'submitted' }, error: null });
    const response = await POST(request({
      action: 'submit_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002'
    }));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('submit_professional_application', {
      p_professional_profile_id: '00000000-0000-4000-8000-000000000002'
    });
  });

  it('rejects duplicate service delivery modes before database writes', async () => {
    const response = await POST(request({
      action: 'add_service',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002',
      name: 'Braiding',
      description: null,
      category: 'Hair',
      duration_minutes: 60,
      price_minor: 250000,
      delivery_modes: ['studio','studio']
    }));
    expect(response.status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('maps missing setup requirements to actionable submission feedback', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'professional_availability_required' }
    });
    const response = await POST(request({
      action: 'submit_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002'
    }));
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error.code).toBe('professional_availability_required');
    expect(body.error.message).toContain('availability rule');
  });

  it('does not treat a final rejected application as a successful resubmission', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'professional_application_not_resubmittable' }
    });
    const response = await POST(request({
      action: 'submit_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002'
    }));
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error.code).toBe('professional_application_not_resubmittable');
    expect(body.error.message).toContain('not currently eligible');
  });

  it('does not retry or bypass the database lifecycle when a submission is stale', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'professional_profile_not_resubmittable' }
    });
    const response = await POST(request({
      action: 'submit_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002'
    }));
    expect(response.status).toBe(409);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it('explains when the database no longer recognizes active independent owner access', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'active_independent_provider_owner_required' }
    });
    const response = await POST(request({
      action: 'submit_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002'
    }));
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error.code).toBe('active_independent_provider_owner_required');
    expect(body.error.message).toContain('Active owner access');
  });

  it('explains when active service delivery modes differ from the application checklist', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'professional_application_delivery_modes_out_of_sync' }
    });
    const response = await POST(request({
      action: 'submit_profile',
      provider_account_id: '00000000-0000-4000-8000-000000000001',
      professional_profile_id: '00000000-0000-4000-8000-000000000002'
    }));
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error.code).toBe('professional_application_delivery_modes_out_of_sync');
    expect(body.error.message).toContain('Refresh your professional setup');
  });
});
