import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ admin: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ admin: mocks.admin }));

import { POST } from '@/app/api/v1/payments/mpesa/callback/route';

describe('M-Pesa callback release gate', () => {
  beforeEach(() => {
    process.env.MPESA_CALLBACK_TOKEN = 'configured-but-not-enabled';
    mocks.admin.mockReset();
  });

  it('rejects callbacks before token processing or database access while disabled', async () => {
    const request = new Request(
      'https://lilland.test/api/v1/payments/mpesa/callback?token=configured-but-not-enabled',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          Body: { stkCallback: { CheckoutRequestID: 'checkout-1', MerchantRequestID: 'merchant-1' } }
        })
      }
    );

    const response = await POST(request);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ResultCode: 1 });
    expect(mocks.admin).not.toHaveBeenCalled();
  });
});
