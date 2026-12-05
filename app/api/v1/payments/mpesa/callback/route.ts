import { timingSafeEqual } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';

type CallbackItem = { Name?: string; Value?: string | number };
type StkCallback = {
  MerchantRequestID?: string;
  CheckoutRequestID?: string;
  ResultCode?: number;
  ResultDesc?: string;
  CallbackMetadata?: { Item?: CallbackItem[] };
};

function validCallbackToken(received: string | null): boolean {
  const expected = process.env.MPESA_CALLBACK_TOKEN;
  if (!expected || expected.length < 32 || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

function metadataValue(items: CallbackItem[], name: string): string | number | null {
  return items.find((item) => item.Name === name)?.Value ?? null;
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

  const body = await req.json().catch(() => null) as
    | { Body?: { stkCallback?: StkCallback } }
    | null;
  const callback = body?.Body?.stkCallback;
  if (!callback?.CheckoutRequestID || !callback.MerchantRequestID ||
      typeof callback.ResultCode !== 'number') {
    return Response.json({ error: 'invalid_callback' }, { status: 400 });
  }

  const items = callback.CallbackMetadata?.Item ?? [];
  const amount = metadataValue(items, 'Amount');
  const receipt = metadataValue(items, 'MpesaReceiptNumber');
  const phone = metadataValue(items, 'PhoneNumber');

  const { data, error } = await admin().rpc('process_mpesa_callback', {
    p_checkout_request_id: callback.CheckoutRequestID,
    p_merchant_request_id: callback.MerchantRequestID,
    p_result_code: callback.ResultCode,
    p_result_description: callback.ResultDesc ?? null,
    p_receipt_number: receipt === null ? null : String(receipt),
    p_amount: amount === null ? null : Number(amount),
    p_phone: phone === null ? null : String(phone),
    p_payload: body
  });

  if (error) {
    console.error('mpesa_callback_processing_failed', error.message);
    return Response.json({ error: 'callback_processing_failed' }, { status: 500 });
  }
  if (data !== true) {
    // Daraja may deliver the callback before the STK response IDs are committed.
    // Persist it and replay it from record_mpesa_stk_request once those IDs exist.
    const { error: inboxError } = await admin().rpc('store_mpesa_callback_for_later', {
      p_checkout_request_id: callback.CheckoutRequestID,
      p_merchant_request_id: callback.MerchantRequestID,
      p_payload: body
    });
    if (inboxError) {
      console.error('mpesa_callback_inbox_failed', inboxError.message);
      return Response.json({ error: 'callback_processing_failed' }, { status: 500 });
    }
    // Retry immediately as well: this closes the race where STK IDs are saved
    // after the first processing attempt but before the inbox insert completes.
    const { error: replayError } = await admin().rpc('replay_pending_mpesa_callback', {
      p_checkout_request_id: callback.CheckoutRequestID,
      p_merchant_request_id: callback.MerchantRequestID
    });
    if (replayError) {
      console.error('mpesa_callback_replay_failed', replayError.message);
      return Response.json({ error: 'callback_processing_failed' }, { status: 500 });
    }
  }

  return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}
