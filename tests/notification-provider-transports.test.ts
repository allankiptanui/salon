import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendResendEmail, sendTwilioMessage } from '../lib/notifications/provider-transports';

const envKeys = [
  'RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN', 'TWILIO_SMS_FROM', 'TWILIO_WHATSAPP_FROM',
  'TWILIO_WHATSAPP_TEMPLATE_SID', 'TWILIO_STATUS_CALLBACK_URL'
] as const;
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));

describe('notification provider transport timeouts and retry semantics', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    for (const key of envKeys) delete process.env[key];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const key of envKeys) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('does not call Resend when credentials or sender are missing', async () => {
    await expect(sendResendEmail({
      to: 'customer@example.test', subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.', idempotencyKey: 'job-1'
    })).resolves.toEqual({ configured: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses a bounded Resend request and stable idempotency key', async () => {
    process.env.RESEND_API_KEY = 're_test_only';
    process.env.RESEND_FROM_EMAIL = 'Lilland Test <test@example.test>';
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ id: 'email_test_123' }), { status: 200 }));
    await expect(sendResendEmail({
      to: 'customer@example.test', subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.', idempotencyKey: 'delivery-job-123'
    })).resolves.toEqual({ configured: true, ok: true, reference: 'email_test_123' });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('delivery-job-123');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('keeps Resend network failures retryable with the stable job idempotency key', async () => {
    process.env.RESEND_API_KEY = 're_test_only';
    process.env.RESEND_FROM_EMAIL = 'Lilland Test <test@example.test>';
    vi.mocked(fetch).mockRejectedValue(new Error('network timeout'));
    await expect(sendResendEmail({
      to: 'customer@example.test', subject: 'Booking confirmed',
      text: 'Your appointment is confirmed.', idempotencyKey: 'delivery-job-123'
    })).resolves.toEqual({ configured: true, ok: false });
  });

  it('marks an unknown Twilio transport outcome ambiguous to prevent duplicate messages', async () => {
    process.env.TWILIO_ACCOUNT_SID = 'AC123';
    process.env.TWILIO_AUTH_TOKEN = 'test-token';
    process.env.TWILIO_SMS_FROM = '+15551234567';
    vi.mocked(fetch).mockRejectedValue(new Error('network timeout'));
    await expect(sendTwilioMessage('sms', '0712345678', 'Booking confirmed', 'Your appointment is confirmed.'))
      .resolves.toEqual({ configured: true, ok: false, ambiguous: true });
  });

  it('uses a bounded Twilio request and normalizes Kenyan mobile numbers', async () => {
    process.env.TWILIO_ACCOUNT_SID = 'AC123';
    process.env.TWILIO_AUTH_TOKEN = 'test-token';
    process.env.TWILIO_SMS_FROM = '+15551234567';
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ sid: 'SM123' }), { status: 201 }));
    await expect(sendTwilioMessage('sms', '0712345678', 'Booking confirmed', 'Your appointment is confirmed.'))
      .resolves.toEqual({ configured: true, ok: true, reference: 'SM123' });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json');
    expect(new Headers(init.headers).get('Authorization')).toBe(`Basic ${Buffer.from('AC123:test-token').toString('base64')}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(String(init.body)).toContain('To=%2B254712345678');
  });
});
