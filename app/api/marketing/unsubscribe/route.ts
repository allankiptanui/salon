import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';
import { verifyUnsubscribeToken } from '@/lib/marketing';

export const runtime = 'nodejs';

const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};

function textResponse(message: string, status = 200) {
  return new NextResponse(message, {
    status,
    headers: { ...RESPONSE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function verifyToken(token: string): { id: string | null; unavailable: boolean } {
  try {
    return { id: verifyUnsubscribeToken(token), unavailable: false };
  } catch {
    return { id: null, unavailable: true };
  }
}

async function applyUnsubscribe(subscriberId: string) {
  const db = admin();
  const { data: subscriber, error: lookupError } = await db
    .from('marketing_subscribers')
    .select('id,email,status')
    .eq('id', subscriberId)
    .maybeSingle();

  if (lookupError) return textResponse('Could not process your request. Please retry.', 503);
  if (!subscriber) {
    return textResponse('Your request has been processed. If this address was subscribed, it is now unsubscribed.');
  }

  if (subscriber.status !== 'unsubscribed') {
    const { error: updateError } = await db
      .from('marketing_subscribers')
      .update({
        status: 'unsubscribed',
        confirmation_token_hash: null,
        confirmation_expires_at: null,
        updated_at: new Date().toISOString()
      })
      .eq('id', subscriberId);
    if (updateError) return textResponse('Could not process your request. Please retry.', 503);
  }

  // Keep the audit write idempotent so a retry can complete it after a transient failure.
  const { data: existingEvent, error: eventLookupError } = await db
    .from('marketing_consent_events')
    .select('id')
    .eq('subscriber_id', subscriberId)
    .eq('action', 'unsubscribed')
    .eq('source', 'email_link')
    .maybeSingle();

  if (eventLookupError) return textResponse('Your unsubscribe was saved, but its audit record could not be confirmed. Please retry.', 503);
  if (!existingEvent) {
    const { error: eventInsertError } = await db.from('marketing_consent_events').insert({
      subscriber_id: subscriberId,
      email: subscriber.email,
      action: 'unsubscribed',
      source: 'email_link'
    });
    if (eventInsertError) return textResponse('Your unsubscribe was saved, but its audit record could not be saved. Please retry.', 503);
  }

  return textResponse('You have been unsubscribed from Lilland Salon marketing emails. Booking and account messages are unaffected.');
}

// GET only presents an explicit confirmation action; link-preview scanners cannot unsubscribe recipients.
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (token.length > 160) return textResponse('Invalid unsubscribe link.', 400);
  const verified = verifyToken(token);
  if (verified.unavailable) return textResponse('Unsubscribe is temporarily unavailable. Please retry later.', 503);
  if (!verified.id) return textResponse('Invalid unsubscribe link.', 400);

  const action = '/api/marketing/unsubscribe?token=' + encodeURIComponent(token);
  const html = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · Lilland Salon</title></head>' +
    '<body style="font-family:system-ui;max-width:34rem;margin:4rem auto;padding:1rem">' +
    '<h1>Unsubscribe from salon marketing emails</h1>' +
    '<p>Choose below to stop receiving promotional emails from Lilland Salon. Booking and account messages will continue.</p>' +
    '<form method="post" action="' + action + '"><button type="submit">Unsubscribe</button></form>' +
    '</body></html>';

  return new NextResponse(html, {
    status: 200,
    headers: {
      ...RESPONSE_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"
    }
  });
}

// Supports RFC 8058 one-click POSTs and the explicit confirmation form above.
export async function POST(request: Request) {
  const raw = await request.text().catch(() => '');
  if (raw.length > 2_048) return textResponse('Unsubscribe request is too large.', 413);

  const url = new URL(request.url);
  let bodyToken = '';
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const body: unknown = raw ? JSON.parse(raw) : {};
      if (body && typeof body === 'object' && typeof (body as { token?: unknown }).token === 'string') {
        bodyToken = (body as { token: string }).token;
      }
    } catch {
      return textResponse('Invalid unsubscribe request.', 400);
    }
  } else if (raw) {
    bodyToken = new URLSearchParams(raw).get('token') ?? '';
  }

  const token = bodyToken || url.searchParams.get('token') || '';
  if (token.length > 160) return textResponse('Invalid unsubscribe link.', 400);
  const verified = verifyToken(token);
  if (verified.unavailable) return textResponse('Unsubscribe is temporarily unavailable. Please retry later.', 503);
  if (!verified.id) return textResponse('Invalid unsubscribe link.', 400);

  return applyUnsubscribe(verified.id);
}
