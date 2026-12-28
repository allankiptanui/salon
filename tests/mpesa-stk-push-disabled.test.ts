import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  guard: vi.fn(),
  initiateStkPush: vi.fn()
}));

vi.mock('@/lib/api', () => ({
  fail: (status: number, code: string, message: string) =>
    new Response(JSON.stringify({ error: { code, message } }), {
      status,
      headers: { 'content-type': 'application/json' }
    }),
  guard: mocks.guard,
  ok: vi.fn()
}));
vi.mock('@/lib/supabase/admin', () => ({ admin: mocks.admin }));
vi.mock('@/lib/mpesa/daraja', () => ({ initiateStkPush: mocks.initiateStkPush }));

import { POST } from '@/app/api/v1/payments/mpesa/stk-push/route';

describe('M-Pesa STK Push release gate', () => {
  it('rejects direct API initiation before auth, database access or Daraja network calls while disabled', async () => {
    const response = await POST(new Request(
      'https://lilland.test/api/v1/payments/mpesa/stk-push',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ appointmentId: '00000000-0000-4000-8000-000000000001', phone: '254700000000' })
      }
    ));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: 'mpesa_disabled' } });
    expect(mocks.guard).not.toHaveBeenCalled();
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(mocks.initiateStkPush).not.toHaveBeenCalled();
  });
});
