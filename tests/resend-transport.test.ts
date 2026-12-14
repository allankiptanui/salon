import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendResendEmail } from '../lib/notifications/resend';

const originalKey = process.env.RESEND_API_KEY;
const originalFrom = process.env.RESEND_FROM_EMAIL;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = originalKey;
  if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
  else process.env.RESEND_FROM_EMAIL = originalFrom;
});

describe('isolated Resend transport', () => {
  it('does not attempt delivery when credentials or sender are missing', async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM_EMAIL;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendResendEmail({
      to: 'customer@example.test',
      subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.',
      idempotencyKey: 'job-1',
    })).resolves.toEqual({ configured: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the expected payload and stable idempotency key to the provider boundary', async () => {
    process.env.RESEND_API_KEY = 're_test_only';
    process.env.RESEND_FROM_EMAIL = 'Lilland Test <test@example.test>';
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'email_test_123' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendResendEmail({
      to: 'customer@example.test',
      subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.',
      idempotencyKey: 'delivery-job-123',
    })).resolves.toEqual({ configured: true, ok: true, reference: 'email_test_123' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer re_test_only');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('delivery-job-123');
    expect(JSON.parse(String(init.body))).toEqual({
      from: 'Lilland Test <test@example.test>',
      to: 'customer@example.test',
      subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.',
    });
  });

  it('turns provider errors and network failures into retryable outcomes', async () => {
    process.env.RESEND_API_KEY = 're_test_only';
    process.env.RESEND_FROM_EMAIL = 'Lilland Test <test@example.test>';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('provider unavailable', { status: 503 }))
      .mockRejectedValueOnce(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const input = {
      to: 'customer@example.test',
      subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.',
      idempotencyKey: 'delivery-job-456',
    };
    await expect(sendResendEmail(input)).resolves.toEqual({ configured: true, ok: false });
    await expect(sendResendEmail(input)).resolves.toEqual({ configured: true, ok: false });
  });
});
