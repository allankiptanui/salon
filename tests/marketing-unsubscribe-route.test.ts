import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  verifyUnsubscribeToken: vi.fn()
}));

vi.mock('@/lib/supabase/admin', () => ({ admin: mocks.admin }));
vi.mock('@/lib/marketing', () => ({ verifyUnsubscribeToken: mocks.verifyUnsubscribeToken }));

import { GET, POST } from '@/app/api/marketing/unsubscribe/route';

const subscriberId = '12345678-1234-4234-8234-123456789012';

function createDb(options: {
  subscriber?: { id: string; email: string; status: string } | null;
  existingEvent?: { id: number } | null;
} = {}) {
  const subscriber = options.subscriber === undefined
    ? { id: subscriberId, email: 'customer@example.test', status: 'subscribed' }
    : options.subscriber;
  const subscriberQuery: any = {
    select: vi.fn(() => subscriberQuery),
    eq: vi.fn(() => subscriberQuery),
    maybeSingle: vi.fn().mockResolvedValue({ data: subscriber, error: null }),
    update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }))
  };
  const eventQuery: any = {
    select: vi.fn(() => eventQuery),
    eq: vi.fn(() => eventQuery),
    maybeSingle: vi.fn().mockResolvedValue({ data: options.existingEvent ?? null, error: null }),
    insert: vi.fn().mockResolvedValue({ error: null })
  };
  const from = vi.fn((table: string) => table === 'marketing_subscribers' ? subscriberQuery : eventQuery);
  mocks.admin.mockReturnValue({ from });
  return { from, subscriberQuery, eventQuery };
}

describe('marketing unsubscribe route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUnsubscribeToken.mockReturnValue(subscriberId);
  });

  it('GET displays an explicit confirmation and does not mutate the subscription', async () => {
    const db = createDb();
    const response = await GET(new Request('https://salon.example/api/marketing/unsubscribe?token=signed-token'));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('method="post"');
    expect(html).toContain('Unsubscribe');
    expect(db.from).not.toHaveBeenCalled();
  });

  it('POST unsubscribes and records one consent event', async () => {
    const db = createDb();
    const response = await POST(new Request(
      'https://salon.example/api/marketing/unsubscribe?token=signed-token',
      { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }
    ));

    expect(response.status).toBe(200);
    expect(db.from).toHaveBeenCalledWith('marketing_subscribers');
    expect(db.subscriberQuery.update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'unsubscribed',
      confirmation_token_hash: null,
      confirmation_expires_at: null
    }));
    expect(db.from).toHaveBeenCalledWith('marketing_consent_events');
    expect(db.eventQuery.insert).toHaveBeenCalledWith({
      subscriber_id: subscriberId,
      email: 'customer@example.test',
      action: 'unsubscribed',
      source: 'email_link'
    });
  });

  it('does not duplicate the audit event on a repeated one-click request', async () => {
    const db = createDb({
      subscriber: { id: subscriberId, email: 'customer@example.test', status: 'unsubscribed' },
      existingEvent: { id: 1 }
    });
    const response = await POST(new Request(
      'https://salon.example/api/marketing/unsubscribe?token=signed-token',
      { method: 'POST', body: 'List-Unsubscribe=One-Click' }
    ));

    expect(response.status).toBe(200);
    expect(db.subscriberQuery.update).not.toHaveBeenCalled();
    expect(db.eventQuery.insert).not.toHaveBeenCalled();
  });

  it('rejects invalid tokens without accessing subscriber data', async () => {
    mocks.verifyUnsubscribeToken.mockReturnValue(null);
    const response = await POST(new Request('https://salon.example/api/marketing/unsubscribe?token=bad', { method: 'POST' }));

    expect(response.status).toBe(400);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('fails closed when the HMAC secret is unavailable', async () => {
    mocks.verifyUnsubscribeToken.mockImplementation(() => { throw new Error('missing secret'); });
    const response = await GET(new Request('https://salon.example/api/marketing/unsubscribe?token=signed-token'));

    expect(response.status).toBe(503);
    expect(mocks.admin).not.toHaveBeenCalled();
  });
});
