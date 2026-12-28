import { admin } from '@/lib/supabase/admin';
import { MPESA_ENABLED } from '@/lib/salon/payment-availability';

type Callback = {
  Body?: { stkCallback?: {
    MerchantRequestID?: string;
    CheckoutRequestID?: string;
  } };
};

export async function POST(req: Request) {
  // This hard gate is intentionally false until M-Pesa payment acceptance and
  // separate platform approval are complete. A configured callback token alone
  // must never activate provider callbacks.
  if (!MPESA_ENABLED) {
    return Response.json(
      { ResultCode: 1, ResultDesc: 'M-Pesa callbacks are disabled pending payment acceptance.' },
      { status: 503 }
    );
  }

  const suppliedToken = new URL(req.url).searchParams.get('token');
  const expectedToken = process.env.MPESA_CALLBACK_TOKEN;
  if (!expectedToken || !suppliedToken || suppliedToken !== expectedToken) {
    return Response.json({ ResultCode: 1, ResultDesc: 'Unauthorized' }, { status: 401 });
  }

  const payload = await req.json().catch(() => null) as Callback | null;
  const callback = payload?.Body?.stkCallback;
  const checkoutId = callback?.CheckoutRequestID;
  const merchantId = callback?.MerchantRequestID;
  if (!checkoutId || !merchantId || !payload) {
    return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  const db = admin();
  const { error: storeError } = await db.rpc('store_mpesa_callback_for_later', {
    p_checkout_request_id: checkoutId,
    p_merchant_request_id: merchantId,
    p_payload: payload
  });
  if (storeError) {
    console.error('mpesa_callback_store_error', storeError.message);
    return Response.json({ ResultCode: 0, ResultDesc: 'Accepted for retry' });
  }

  const { data, error } = await db.rpc('replay_pending_mpesa_callback', {
    p_checkout_request_id: checkoutId,
    p_merchant_request_id: merchantId
  });
  if (error) console.error('mpesa_callback_process_error', error.message);
  return Response.json({ ResultCode: 0, ResultDesc: data ? 'Processed' : 'Accepted' });
}
