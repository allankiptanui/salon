import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';
import { initiateMpesaStkPush, normalizeKenyanPhone } from '@/lib/mpesa';
import { MPESA_ENABLED } from '@/lib/salon/payment-availability';

const bodySchema = z.object({
  phone: z.string().trim().min(9).max(20)
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (session.role !== 'customer') {
    return fail(403, 'forbidden', 'Only the customer who made the booking can pay its deposit.');
  }
  if (!MPESA_ENABLED) {
    return fail(503, 'payment_method_unavailable', 'M-Pesa payments are temporarily on hold. Please arrange your deposit with salon reception. No payment was initiated.');
  }
  if (!(await rateLimit(`${session.userId}:mpesa-stk`, 3, 60_000))) {
    return fail(429, 'rate_limited', 'Too many payment requests. Try again shortly.');
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return fail(400, 'invalid', 'Invalid appointment ID.');
  }
  const idempotencyKey = req.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    return fail(400, 'invalid_idempotency_key', 'Provide a unique Idempotency-Key header.');
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Enter a valid Kenyan mobile number.');

  let phone: string;
  try {
    phone = normalizeKenyanPhone(parsed.data.phone);
  } catch {
    return fail(400, 'invalid_phone', 'Use a valid Safaricom number, for example 07XXXXXXXX or 2547XXXXXXXX.');
  }

  const db = admin();
  const { data: configuredPercent, error: policyError } = await db.rpc('setting_int_for_salon', {
    p_salon: session.salonId, p_key: 'deposit_percent', p_default: 30
  });
  const percent = Number(configuredPercent);
  if (policyError || !Number.isInteger(percent) || percent < 1 || percent > 100) {
    console.error('salon_deposit_policy_unavailable', policyError?.message);
    return fail(503, 'payments_unavailable', 'The salon deposit policy could not be loaded.');
  }
  const { data: appointment, error: appointmentError } = await db.from('appointments')
    .select('branch_id').eq('id', id).eq('salon_id', session.salonId).eq('customer_id', session.userId).maybeSingle();
  if (appointmentError) return fail(500, 'payment_failed', 'Could not verify the booking.');
  if (!appointment) return fail(404, 'not_found', 'Booking not found.');

  const { error: expiryError } = await db.rpc('expire_unpaid_appointment_holds', {
    p_actor: session.userId, p_salon: session.salonId, p_branch: appointment.branch_id
  });
  if (expiryError) {
    console.error('mpesa_hold_expiry_failed', expiryError.message);
    return fail(500, 'payment_failed', 'Could not validate the booking hold. Please try again.');
  }
  const { data, error } = await db.rpc('create_mpesa_payment_for_salon', {
    p_actor: session.userId,
    p_salon: session.salonId,
    p_appointment: id,
    p_phone: phone,
    p_deposit_percent: percent,
    p_idempotency_key: idempotencyKey
  });
  if (error) {
    const message = error.message || '';
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This idempotency key belongs to a different payment operation.');
    if (message.includes('payment_in_progress')) {
      return fail(409, 'payment_in_progress', 'A payment request is already in progress for this booking.');
    }
    if (message.includes('already_paid')) return fail(409, 'already_paid', 'This booking already has a recorded deposit or payment.');
    if (message.includes('not_found')) return fail(404, 'not_found', 'Booking not found.');
    if (message.includes('appointment_not_payable')) return fail(409, 'appointment_not_payable', 'This booking cannot accept a deposit.');
    if (message.includes('invalid_phone')) return fail(400, 'invalid_phone', 'Enter a valid Kenyan mobile number.');
    console.error('mpesa_payment_create_failed', message);
    return fail(500, 'payment_failed', 'Could not start the payment. Please try again.');
  }

  const payment = Array.isArray(data) ? data[0] : data;
  if (!payment?.payment_id || !payment.amount) {
    return fail(500, 'payment_failed', 'Could not prepare the payment.');
  }
  if (payment.status === 'pending') {
    return fail(409, 'payment_in_progress', 'A payment request already exists. Check your phone for the STK prompt.');
  }
  if (payment.status === 'succeeded') {
    return ok({ paymentId: payment.payment_id, status: 'succeeded', amount: payment.amount });
  }
  if (payment.status === 'initiating' && payment.is_new !== true) {
    return fail(409, 'payment_in_progress', 'A previous request is still being reconciled. Contact the salon before retrying.');
  }
  if (payment.status !== 'initiating') {
    return fail(409, 'payment_retry_required', 'The previous attempt failed. Submit a new Idempotency-Key to retry.');
  }

  try {
    const stk = await initiateMpesaStkPush({
      phone,
      amount: payment.amount,
      accountReference: `LILLAND-${id.slice(0, 4)}`,
      transactionDescription: 'Salon deposit'
    });

    const { error: recordError } = await db.rpc('record_mpesa_stk_request', {
      p_payment_id: payment.payment_id,
      p_merchant_request_id: stk.merchantRequestId,
      p_checkout_request_id: stk.checkoutRequestId
    });
    if (recordError) {
      console.error('mpesa_stk_reference_save_failed', recordError.message);
      return fail(500, 'payment_tracking_error', 'The payment prompt was sent but could not be tracked. Contact the salon before retrying.');
    }

    return ok({
      paymentId: payment.payment_id,
      status: 'pending',
      amount: payment.amount,
      currency: 'KES',
      message: 'Check your phone and enter your M-Pesa PIN to approve the deposit.'
    }, 202);
  } catch (error) {
    await db.rpc('fail_mpesa_payment', {
      p_payment_id: payment.payment_id,
      p_reason: error instanceof Error ? error.message : 'STK request failed'
    });
    console.error('mpesa_stk_initiation_failed');
    return fail(502, 'mpesa_unavailable', 'M-Pesa could not start the payment. Please try again.');
  }
}


// Customers can see their own payment attempts; salon managers can reconcile
// payments for appointments in their active salon. No browser-supplied salon ID is trusted.
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (session.role === 'staff') {
    return fail(403, 'forbidden', 'You are not allowed to view payment records.');
  }
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return fail(400, 'invalid', 'Invalid appointment ID.');
  }

  const db = admin();
  if (session.role === 'manager' || session.role === 'receptionist') {
    const { data: appointment, error: appointmentError } = await db.from('appointments')
      .select('branch_id').eq('id',id).eq('salon_id',session.salonId).maybeSingle();
    if (appointmentError) return fail(500, 'server_error', 'Could not verify appointment access.');
    if (!appointment) return fail(404, 'not_found', 'Appointment not found.');
    if (!session.branchIds.includes(appointment.branch_id)) return fail(403, 'branch_forbidden', 'You cannot view payment records outside your assigned branches.');
  }

  let query = db.from('salon_payments')
    .select('id,amount,currency,status,provider,mpesa_receipt_number,created_at,completed_at,receipt_number,amount_received,change_due')
    .eq('salon_id', session.salonId)
    .eq('appointment_id', id)
    .order('created_at', { ascending: false })
    .limit(20);
  if (session.role === 'customer') query = query.eq('customer_id', session.userId);

  const { data, error } = await query;
  if (error) {
    console.error('mpesa_payment_history_failed', error.message);
    return fail(500, 'server_error', 'Could not load payment history.');
  }
  const rows = data ?? [];
  const { data: refundRequests, error: refundError } = rows.length
    ? await db.from('cash_refund_requests').select('payment_id,status')
        .eq('salon_id',session.salonId).in('payment_id',rows.map((payment:any)=>payment.id))
    : { data: [] as any[], error: null };
  if (refundError) return fail(500, 'server_error', 'Could not load refund request status.');
  const refundStatus = new Map((refundRequests??[]).map((r:any)=>[r.payment_id,r.status]));

  // Reception refund approvals are tracked in manager_requests because a
  // receptionist cannot execute or approve a refund. Surface that pending
  // request alongside the cash-refund request state in the same history view.
  const {data:receptionRequests,error:receptionRequestError}=session.role!=='customer'&&rows.length
    ? await db.from('manager_requests').select('description,status')
        .eq('salon_id',session.salonId).eq('title','Reception refund approval requested')
        .in('status',['submitted','under_review','awaiting_information','in_progress']).limit(200)
    : {data:[] as any[],error:null};
  if(receptionRequestError)return fail(500,'server_error','Could not load reception refund request status.');
  const pendingReceptionPayments=new Set<string>();
  for(const payment of rows) {
    if((receptionRequests??[]).some((request:any)=>request.description.includes(`Payment ID: ${payment.id}`))) {
      pendingReceptionPayments.add(payment.id);
    }
  }
  return ok(rows.map((payment:any)=>({
    ...payment,
    refund_request_status: refundStatus.get(payment.id) ?? (pendingReceptionPayments.has(payment.id)?'pending':null)
  })));
}
