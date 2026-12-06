import { admin } from '@/lib/supabase/admin';
import { fail, guard, ok } from '@/lib/api';
import { normalizeKePhone } from '@/lib/salon/phone';
import { initiateStkPush } from '@/lib/mpesa/daraja';

export async function POST(req: Request) {
  const g = await guard('appointment:book', { limit: 5 });
  if ('res' in g) return g.res;
  const body = await req.json().catch(() => null) as { appointmentId?: string; phone?: string } | null;
  if (!body?.appointmentId || typeof body.phone !== 'string') return fail(400, 'invalid', 'Appointment and phone number are required.');
  const phone = normalizeKePhone(body.phone);
  if (!phone) return fail(400, 'invalid_phone', 'Enter a valid Kenyan mobile number.');

  const db = admin();
  const { data: appointment, error } = await db.from('appointments')
    .select('id,customer_id,price,payment_status')
    .eq('id', body.appointmentId).eq('customer_id', g.s.userId).maybeSingle();
  if (error || !appointment) return fail(404, 'appointment_not_found', 'Appointment was not found.');
  if (appointment.payment_status === 'paid') return fail(409, 'already_paid', 'This appointment is already paid.');
  if (!Number.isInteger(appointment.price) || appointment.price < 1) return fail(400, 'invalid_amount', 'This appointment cannot be paid online.');

  const { data: payment, error: insertError } = await db.from('payment_transactions').insert({
    appointment_id: appointment.id, customer_id: g.s.userId, amount: appointment.price, phone, provider: 'mpesa', status: 'pending'
  }).select('id').single();
  if (insertError || !payment) return fail(500, 'payment_create_failed', 'Could not start payment. Please try again.');

  try {
    const result = await initiateStkPush({
      phone, amount: appointment.price, accountReference: `SALON${appointment.id.replace(/-/g, '').slice(0, 8)}`,
      description: 'Salon booking'
    });
    const { error: updateError } = await db.from('payment_transactions').update({
      merchant_request_id: result.MerchantRequestID, checkout_request_id: result.CheckoutRequestID, updated_at: new Date().toISOString()
    }).eq('id', payment.id);
    if (updateError) throw new Error('payment_record_update_failed');
    return ok({ paymentId: payment.id, checkoutRequestId: result.CheckoutRequestID, message: 'STK Push sent. Enter your M-PESA PIN on your phone.' }, 202);
  } catch (e) {
    await db.from('payment_transactions').update({ status: 'failed', result_description: e instanceof Error ? e.message : 'STK Push failed', updated_at: new Date().toISOString() }).eq('id', payment.id);
    console.error('mpesa_stk_error', e);
    return fail(502, 'mpesa_unavailable', 'Could not send the M-PESA prompt. Please try again.');
  }
}
