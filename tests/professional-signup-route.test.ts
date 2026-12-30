import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  upsert: vi.fn(),
  rpc: vi.fn(),
  error: vi.fn()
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

function request(body: unknown = payload, headers: HeadersInit = {
  'content-type': 'application/json',
  'x-vercel-forwarded-for': '203.0.113.10',
  'x-real-ip': '198.51.100.20'
}) {
  return new Request('http://localhost/api/v1/professionals/signup', {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
}

describe('professional signup route protections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue(true);
    mocks.insert.mockResolvedValue({ error: null });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert: mocks.insert, upsert: mocks.upsert });
    mocks.createUser.mockResolvedValue({
      data: { user: { id: 'user-professional-1', email_confirmed_at: null } },
      error: null
    });
    mocks.rpc.mockResolvedValue({ data: 'application-1', error: null });
    mocks.deleteUser.mockResolvedValue({ data: { user: null }, error: null });
    mocks.error.mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(mocks.error);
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

  it('fails closed before Auth creation when no trusted ingress IP is present', async () => {
    const response = await POST(request(payload, { 'content-type': 'application/json' }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error.code).toBe('request_identity_unavailable');
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.rateLimit).toHaveBeenCalledTimes(1);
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
    expect(mocks.rateLimit).toHaveBeenNthCalledWith(
      2,
      `professional-signup:ip:${createHash('sha256').update('203.0.113.10').digest('hex')}`,
      20,
      60 * 60_000
    );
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
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('queues a cleanup record when consent failure rollback cannot delete the Auth identity', async () => {
    mocks.insert.mockResolvedValue({ error: { code: 'consent_write_failed' } });
    mocks.deleteUser.mockResolvedValue({ error: { code: 'auth_delete_failed' } });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.from).toHaveBeenNthCalledWith(2, 'professional_signup_auth_cleanup_queue');
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      auth_user_id: 'user-professional-1',
      failure_stage: 'consent_persistence',
      cleanup_error_code: 'auth_delete_failed',
      status: 'pending'
    }), { onConflict: 'auth_user_id' });
  });

  it('logs only correlation and stable error codes if cleanup enqueue also fails', async () => {
    mocks.insert.mockResolvedValue({ error: { code: 'consent_write_failed' } });
    mocks.deleteUser.mockResolvedValue({ error: { code: 'auth_delete_failed' } });
    mocks.upsert.mockResolvedValue({ error: { code: 'queue_unavailable' } });
    const response = await POST(request());
    expect(response.status).toBe(503);
    const logged = JSON.stringify(mocks.error.mock.calls);
    expect(logged).toContain('auth_delete_failed');
    expect(logged).toContain('queue_unavailable');
    expect(logged).not.toContain(payload.email);
    expect(logged).not.toContain(payload.phone);
    expect(logged).not.toContain(payload.password);
  });

  it('deletes the newly-created auth user if application initialization fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'migration_missing' } });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.deleteUser).toHaveBeenCalledWith('user-professional-1');
  });

  it('queues application initialization cleanup when Auth deletion fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'migration_missing' } });
    mocks.deleteUser.mockResolvedValue({ error: { code: 'auth_delete_failed' } });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      failure_stage: 'application_initialization',
      status: 'pending'
    }), { onConflict: 'auth_user_id' });
  });
});
