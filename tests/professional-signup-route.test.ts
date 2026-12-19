import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  rpc: vi.fn()
}));

vi.mock('@/lib/rate-limit', () => ({ rateLimit: mocks.rateLimit }));
vi.mock('@/lib/supabase/admin', () => ({
  admin: () => ({
    auth: { admin: { createUser: mocks.createUser, deleteUser: mocks.deleteUser } },
    from: mocks.from,
    rpc: mocks.rpc
  })
}));

import { POST } from '../app/api/v1/professionals/signup/route';

const payload = {
  first_name: 'Amina',
  last_name: 'Njeri',
  phone: '0712 345 678',
  email: 'amina@example.com',
  password: 'StrongPass123!',
  confirm_password: 'StrongPass123!',
  accept_terms: true,
  accept_privacy: true,
  delivery_mode: 'studio'
};

function request(body: unknown = payload) {
  return new Request('http://localhost/api/v1/professionals/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.20' },
    body: JSON.stringify(body)
  });
}

describe('professional signup route protections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue(true);
    mocks.insert.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert: mocks.insert });
    mocks.createUser.mockResolvedValue({
      data: { user: { id: 'user-professional-1', email_confirmed_at: null } },
      error: null
    });
    mocks.rpc.mockResolvedValue({ data: 'application-1', error: null });
    mocks.deleteUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  it('returns a generic response when the email is already registered', async () => {
    mocks.createUser.mockResolvedValue({ data: { user: null }, error: { code: 'email_exists' } });
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error.message).toContain('If you already registered');
    expect(body.error.message).not.toContain(payload.email);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('blocks requests when the shared email rate limiter denies the request', async () => {
    mocks.rateLimit.mockResolvedValueOnce(false);
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(429);
    expect(body.error.code).toBe('rate_limited');
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('blocks requests when the shared IP rate limiter denies the request', async () => {
    mocks.rateLimit.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('creates an unverified professional, records consent and initializes a draft application', async () => {
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.data.email_verification).toBe('pending');
    expect(body.data.application_status).toBe('draft');
    expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({
      email: payload.email,
      email_confirm: false,
      user_metadata: expect.objectContaining({ account_type: 'independent_professional' })
    }));
    expect(mocks.from).toHaveBeenCalledWith('professional_signup_consents');
    expect(mocks.rpc).toHaveBeenCalledWith('create_professional_application', {
      p_user_id: 'user-professional-1',
      p_delivery_modes: ['studio']
    });
  });

  it('deletes the newly-created auth user if legal consent cannot be recorded', async () => {
    mocks.insert.mockResolvedValue({ error: { code: 'table_missing' } });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.deleteUser).toHaveBeenCalledWith('user-professional-1');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('deletes the newly-created auth user if application initialization fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'migration_missing' } });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.deleteUser).toHaveBeenCalledWith('user-professional-1');
  });
});
