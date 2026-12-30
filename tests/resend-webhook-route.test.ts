import { createHash, createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ admin: () => ({ rpc: mocks.rpc }) }));
import { POST } from '../app/api/v1/notifications/resend/status/route';

const secret = `whsec_${Buffer.from('lilland-webhook-test-secret').toString('base64')}`;
const previousSecret = process.env.RESEND_WEBHOOK_SECRET;
function signedRequest(payload: string, eventId = 'evt_test_123') {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.slice(6), 'base64');
  const signature = createHmac('sha256', key).update(`${eventId}.${timestamp}.${payload}`).digest('base64');
  return new Request('http://localhost/api/v1/notifications/resend/status', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'svix-id': eventId, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` },
    body: payload
  });
}

describe('Resend webhook route RPC contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_WEBHOOK_SECRET = secret;
    mocks.rpc.mockResolvedValue({ data: 'delivered', error: null });
  });
  afterEach(() => {
    if (previousSecret === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
    else process.env.RESEND_WEBHOOK_SECRET = previousSecret;
  });

  it('records the exact signed body digest through the transactional RPC', async () => {
    const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: 'email_provider_123', to: ['Customer@Example.test'] } });
    const response = await POST(signedRequest(payload));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('record_resend_webhook_event_v1', {
      p_event_id: 'evt_test_123', p_event_type: 'email.delivered', p_email: 'customer@example.test',
      p_provider_reference: 'email_provider_123',
      p_payload_sha256: createHash('sha256').update(payload, 'utf8').digest('hex')
    });
    expect(body.data).toMatchObject({ received: true, duplicate: false, pending: false, event: 'email.delivered' });
  });

  it('acknowledges unsupported provider events without a database write', async () => {
    const payload = JSON.stringify({ type: 'email.opened', data: { email_id: 'email_provider_123', to: ['customer@example.test'] } });
    const response = await POST(signedRequest(payload));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({ received: true, ignored: true, event: 'email.opened' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns duplicate status from the transactional processor', async () => {
    mocks.rpc.mockResolvedValue({ data: 'duplicate', error: null });
    const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: 'email_provider_123', to: 'customer@example.test' } });
    const response = await POST(signedRequest(payload));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({ received: true, duplicate: true, pending: false });
  });
});
