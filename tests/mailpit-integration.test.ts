import { describe, expect, it } from 'vitest';
import { sendResendEmail } from '../lib/notifications/resend';

const enabled = process.env.MAILPIT_SMTP_HOST === '127.0.0.1'
  && process.env.MAILPIT_API_URL === 'http://127.0.0.1:8025'
  && process.env.RESEND_API_KEY === 'mailpit-test-only';

async function waitForMessage(subject: string) {
  const api = process.env.MAILPIT_API_URL!;
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${api}/api/v1/messages?limit=50`);
    if (!response.ok) throw new Error(`Mailpit API returned ${response.status}`);
    const payload = await response.json() as { messages?: Array<{ ID?: string; Subject?: string; To?: Array<{ Address?: string }> }> };
    const found = payload.messages?.find(message => message.Subject === subject);
    if (found?.ID) return found;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error('Timed out waiting for the email to appear in Mailpit.');
}

describe.skipIf(!enabled)('Mailpit isolated email acceptance', () => {
  it('delivers through the application Resend boundary into the local Mailpit inbox', async () => {
    const api = process.env.MAILPIT_API_URL!;
    const clear = await fetch(`${api}/api/v1/messages`, { method: 'DELETE' });
    expect(clear.ok).toBe(true);

    const token = `lilland-mailpit-${Date.now()}`;
    const recipient = 'customer@lilland.test';
    const body = 'Your Lilland Salon appointment is confirmed. This message stayed inside Mailpit.';
    const result = await sendResendEmail({
      to: recipient,
      subject: token,
      text: body,
      idempotencyKey: token,
    });

    if (!result.configured || !result.ok) throw new Error('Mailpit transport did not accept the test message.');
    const message = await waitForMessage(token);
    expect(message.To?.some(to => to.Address?.toLowerCase() === recipient)).toBe(true);

    const detailResponse = await fetch(`${api}/api/v1/message/${encodeURIComponent(message.ID!)}`);
    expect(detailResponse.ok).toBe(true);
    const detail = await detailResponse.json() as Record<string, unknown>;
    expect(JSON.stringify(detail)).toContain(body);
    expect(JSON.stringify(detail)).toContain('Lilland Test');
  });
});
