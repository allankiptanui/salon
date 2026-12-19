import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  from: vi.fn(),
  insert: vi.fn()
}));

vi.mock('@/lib/rate-limit', () => ({ rateLimit: mocks.rateLimit }));
vi.mock('@/lib/supabase/admin', () => ({
  admin: () => ({
    auth: { admin: { createUser: mocks.createUser, deleteUser: mocks.deleteUser } },
    from: mocks.from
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
  accept_privacy: true
};

function request() {
  return new Request('http://localhost/api/v1/professionals/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

describe('professional signup route protections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue(true);
    mocks.insert.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert: mocks.insert });
  });

  it('returns a generic response when the email is already registered', async () => {
    mocks.createUser.mockResolvedValue({ data: { user: null }, error: { code: 'email_exists' } });
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error.message).toContain('If you already registered');
    expect(body.error.message).not.toContain(payload.email);
  });

  it('blocks requests when the shared rate limiter denies the email key', async () => {
    mocks.rateLimit.mockResolvedValue(false);
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(429);
    expect(body.error.code).toBe('rate_limited');
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('creates an unverified professional and records consent without a salon-customer write', async () => {
    mocks.createUser.mockResolvedValue({
      data: { user: { id: 'user-professional-1', email_confirmed_at: null } },
      error: null
    });
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.data.email_verification).toBe('pending');
    expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({
      email: payload.email,
      email_confirm: false,
      user_metadata: expect.objectContaining({ account_type: 'independent_professional' })
    }));
    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(mocks.from).toHaveBeenCalledWith('professional_signup_consents');
  });
});
