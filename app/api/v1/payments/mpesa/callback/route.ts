import { timingSafeEqual } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { parseMpesaStkCallback } from '@/lib/mpesa-utils';

function validCallbackToken(received: string | null): boolean {
  const expected = process.env.MPESA_CALLBACK_TOKEN;
  if (!expected || expected.length < 32 || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const contentLength = Number(req.headers.get('content-length') || '0');
  if (contentLength > 32_768) {
    return Response.json({ error: 'payload_too_large' }, { status: 413 });
  }
  const url = new URL(req.url);
  if (!validCallbackToken(url.searchParams.get('token'))) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }

  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody, 'utf8') > 32_768) {
    return Response.json({ error: 'payload_too_large' }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: 'invalid_callback' }, { status: 400 });
  }
  const callback = parseMpesaStkCallback(body);
  if (!callback) return Response.json({ error: 'invalid_callback' }, { status: 400 });

  const db = admin();
  const { data, error } = await db.rpc('process_mpesa_callback', {
    p_checkout_request_id: callback.checkoutRequestId,
    p_merchant_request_id: callback.merchantRequestId,
    p_result_code: callback.resultCode,
    p_result_description: callback.resultDescription,
    p_receipt_number: callback.receiptNumber,
    p_amount: callback.amount,
    p_phone: callback.phone,
    p_payload: body
  });

  if (error) {
    console.error('mpesa_callback_processing_failed', error.message);
    return Response.json({ error: 'callback_processing_failed' }, { status: 500 });
  }
  if (data !== true) {
    // Preserve callbacks that arrive before their STK references are committed.
    const { data: stored, error: inboxError } = await db.rpc('store_mpesa_callback_for_later_v2', {
      p_checkout_request_id: callback.checkoutRequestId,
      p_merchant_request_id: callback.merchantRequestId,
      p_payload: body
    });
    if (inboxError) {
      console.error('mpesa_callback_inbox_failed', inboxError.message);
      return Response.json({ error: 'callback_processing_failed' }, { status: 500 });
    }
    if (stored === true) {
      const { error: replayError } = await db.rpc('replay_pending_mpesa_callback', {
        p_checkout_request_id: callback.checkoutRequestId,
        p_merchant_request_id: callback.merchantRequestId
      });
      if (replayError) {
        console.error('mpesa_callback_replay_failed', replayError.message);
        return Response.json({ error: 'callback_processing_failed' }, { status: 500 });
      }
    } else {
      // Keep the first payload intact; mismatched duplicate callbacks require reconciliation.
      console.error('mpesa_callback_duplicate_payload_mismatch', callback.checkoutRequestId);
    }
  }

  return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}
