import { randomUUID } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, guard, ok } from '@/lib/api';
import { normalizeKePhone } from '@/lib/salon/phone';
import { initiateStkPush } from '@/lib/mpesa/daraja';
import { MPESA_ENABLED } from '@/lib/salon/payment-availability';

export async function POST(req: Request) {
  if (!MPESA_ENABLED) {
    return fail(503, 'mpesa_disabled', 'M-Pesa payments are disabled pending payment acceptance and separate approval.');
  }

  const g = await guard('appointment:book', { limit: 5 });
  if ('res' in g) return g.res;

  const body = await req.json().catch(() => null) as { appointmentId?: string; phone?: string } | null;
  if (!body?.appointmentId || typeof body.phone !== 'string') {
    return fail(400, 'invalid', 'Appointment and phone number are required.');
  }
  const phone = normalizeKePhone(body.phone);
  if (!phone) return fail(400, 'invalid_phone', 'Enter a valid Kenyan mobile number.');

  const db = admin();
  const { data: appointment, error } = await db.from('appointments')
    .select('id,customer_id,salon_id,price,payment_status')
    .eq('id', body.appointmentId)
    .eq('customer_id', g.s.userId)
    .maybeSingle();
  if (error || !appointment) return fail(404, 'appointment_not_found', 'Appointment was not found.');

  const depositPercent = Number(process.env.MPESA_DEPOSIT_PERCENT || '100');
  if (!Number.isInteger(depositPercent) || depositPercent < 1 || depositPercent > 100) {
    return fail(500, 'payment_configuration_error', 'The payment deposit setting is invalid.');
  }

  const idempotencyKey = randomUUID();
  const { data: created, error: createError } = await db.rpc('create_mpesa_payment_for_salon', {
    p_actor: g.s.userId,
    p_salon: appointment.salon_id,
    p_appointment: appointment.id,
    p_phone: phone,
    p_deposit_percent: depositPercent,
    p_idempotency_key: idempotencyKey
  });
  const payment = Array.isArray(created) ? created[0] : created;
  if (createError || !payment?.payment_id) {
    const message = createError?.message ?? 'payment_create_failed';
    if (message.includes('already_paid')) return fail(409, 'already_paid', 'This appointment is already paid.');
    if (message.includes('payment_in_progress')) return fail(409, 'payment_in_progress', 'A payment is already being processed for this appointment.');
    if (message.includes('appointment_not_payable')) return fail(409, 'appointment_not_payable', 'This appointment is no longer payable.');
    if (message.includes('no_payment_due')) return fail(400, 'no_payment_due', 'No payment is due for this appointment.');
    if (message.includes('invalid_phone')) return fail(400, 'invalid_phone', 'Enter a valid Kenyan mobile number.');
    console.error('mpesa_payment_create_error', message);
    return fail(500, 'payment_create_failed', 'Could not create the payment. Please try again.');
  }

  try {
    const result = await initiateStkPush({
      phone,
      amount: payment.amount,
      accountReference: `SALON${appointment.id.replace(/-/g, '').slice(0, 8)}`,
      description: 'Salon booking'
    });
    const { error: recordError } = await db.rpc('record_mpesa_stk_request', {
      p_payment_id: payment.payment_id,
      p_merchant_request_id: result.MerchantRequestID,
      p_checkout_request_id: result.CheckoutRequestID
    });
    if (recordError) throw new Error('stk_response_record_failed');
    return ok({
      paymentId: payment.payment_id,
      checkoutRequestId: result.CheckoutRequestID,
      amount: payment.amount,
      message: 'STK Push sent. Enter your M-PESA PIN on your phone.'
    }, 202);
  } catch (e) {
    await db.rpc('fail_mpesa_payment', {
      p_payment_id: payment.payment_id,
      p_reason: e instanceof Error ? e.message : 'STK request failed'
    });
    console.error('mpesa_stk_error', e);
    return fail(502, 'mpesa_unavailable', 'Could not send the M-PESA prompt. Please try again.');
  }
}
