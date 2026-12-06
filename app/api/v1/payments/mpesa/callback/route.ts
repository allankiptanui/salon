import { admin } from '@/lib/supabase/admin';

type Callback = {
  Body?: { stkCallback?: {
    MerchantRequestID?: string; CheckoutRequestID?: string; ResultCode?: number; ResultDesc?: string;
    CallbackMetadata?: { Item?: Array<{ Name?: string; Value?: string | number }> };
  } };
};

export async function POST(req: Request) {
  const suppliedToken = new URL(req.url).searchParams.get('token');
  const expectedToken = process.env.MPESA_CALLBACK_TOKEN;
  if (!expectedToken || !suppliedToken || suppliedToken !== expectedToken) return Response.json({ ResultCode: 1, ResultDesc: 'Unauthorized' }, { status: 401 });
  const payload = await req.json().catch(() => null) as Callback | null;
  const callback = payload?.Body?.stkCallback;
  const checkoutId = callback?.CheckoutRequestID;
  if (!checkoutId) return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  const db = admin();
  const { data: payment } = await db.from('payment_transactions').select('*')
    .eq('checkout_request_id', checkoutId).maybeSingle();
  if (!payment || payment.status !== 'pending') return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  const resultCode = Number(callback?.ResultCode);
  const metadata = callback?.CallbackMetadata?.Item ?? [];
  const value = (name: string) => metadata.find((item) => item.Name === name)?.Value;
  if (resultCode === 0) {
    const amount = Number(value('Amount'));
    const receipt = value('MpesaReceiptNumber');
    const phone = String(value('PhoneNumber') ?? '');
    if (amount !== payment.amount || phone !== payment.phone || typeof receipt !== 'string' || !receipt) {
      await db.from('payment_transactions').update({
        status: 'failed', result_code: resultCode, result_description: 'Callback metadata did not match the payment request.',
        updated_at: new Date().toISOString()
      }).eq('id', payment.id).eq('status', 'pending');
      return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }
    const { data: updated } = await db.from('payment_transactions').update({
      status: 'success', mpesa_receipt: receipt, result_code: resultCode,
      result_description: callback?.ResultDesc ?? 'Payment successful', updated_at: new Date().toISOString()
    }).eq('id', payment.id).eq('status', 'pending').select('id').maybeSingle();
    if (updated) {
      await db.from('appointments').update({ payment_status: 'paid', updated_at: new Date().toISOString() })
        .eq('id', payment.appointment_id).eq('customer_id', payment.customer_id);
    }
  } else {
    await db.from('payment_transactions').update({
      status: 'failed', result_code: Number.isFinite(resultCode) ? resultCode : null,
      result_description: callback?.ResultDesc ?? 'Payment was not completed.', updated_at: new Date().toISOString()
    }).eq('id', payment.id).eq('status', 'pending');
  }
  return Response.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}
