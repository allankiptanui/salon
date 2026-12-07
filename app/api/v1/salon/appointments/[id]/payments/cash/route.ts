import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.object({ amountReceived: z.number().int().min(1).max(1_000_000), confirmedCashReceived: z.literal(true) });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['receptionist', 'manager'].includes(session.role)) {
    return fail(403, 'forbidden', 'Only receptionists and managers can collect cash.');
  }
  if (!(await rateLimit(`${session.userId}:cash-payment`, 30, 60_000))) {
    return fail(429, 'rate_limited', 'Too many cash payment updates. Try again shortly.');
  }
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment ID.');
  const idempotencyKey = req.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    return fail(400, 'invalid_idempotency_key', 'Provide an Idempotency-Key header.');
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Enter the actual cash amount received in whole KES.');

  const db = admin();
  const { data: appointment, error: appointmentError } = await db.from('appointments')
    .select('id,branch_id,status,payment_status,payment_hold_expires_at').eq('id', id).eq('salon_id', session.salonId).maybeSingle();
  if (appointmentError) {
    console.error('[cash-payment] appointment lookup failed:', appointmentError.message);
    return fail(500, 'payment_failed', 'Could not verify the appointment.');
  }
  if (!appointment) return fail(404, 'not_found', 'Appointment not found.');
  if (!session.branchIds.includes(appointment.branch_id)) return fail(403, 'branch_forbidden', 'You cannot collect cash for an appointment outside your assigned branches.');

  // Do not collect cash while a legacy M-Pesa attempt is still pending. A late provider
  // callback could otherwise turn the same booking into a double collection.
  const { data: pendingMpesa, error: pendingMpesaError } = await db.from('salon_payments')
    .select('id').eq('salon_id', session.salonId).eq('appointment_id', id)
    .eq('provider', 'mpesa').in('status', ['initiating', 'pending']).limit(1);
  if (pendingMpesaError) {
    console.error('[cash-payment] pending provider payment lookup failed:', pendingMpesaError.message);
    return fail(500, 'payment_status_unavailable', 'Could not verify whether another payment is still pending.');
  }
  if (pendingMpesa?.length) {
    return fail(409, 'external_payment_pending', 'A previous M-Pesa payment attempt is still pending. Do not collect another payment until a manager has reconciled that attempt.');
  }

  const { error: expiryError } = await db.rpc('expire_unpaid_appointment_holds', {
    p_actor: session.userId, p_salon: session.salonId, p_branch: appointment.branch_id
  });
  if (expiryError) {
    console.error('[cash-payment] booking hold validation failed:', expiryError.message);
    return fail(500, 'payment_failed', 'Could not validate the booking hold.');
  }
  const pendingHoldWasExpired =
    appointment.status === 'pending' && appointment.payment_status === 'unpaid' &&
    !!appointment.payment_hold_expires_at &&
    new Date(appointment.payment_hold_expires_at).getTime() <= Date.now();
  const { data: drawer, error: drawerError } = await db.from('cash_drawer_sessions')
    .select('id').eq('salon_id', session.salonId).eq('branch_id', appointment.branch_id).is('closed_at', null).maybeSingle();
  if (drawerError) return fail(500, 'drawer_unavailable', 'Could not verify the branch cash drawer.');
  if (!drawer) return fail(409, 'drawer_required', 'Open the branch cash drawer before recording cash.');

  const { data, error } = await db.rpc('record_cash_payment_for_salon', {
    p_actor: session.userId, p_salon: session.salonId, p_appointment: id,
    p_session: drawer.id, p_amount_received: parsed.data.amountReceived, p_idempotency_key: idempotencyKey, p_confirmed: parsed.data.confirmedCashReceived
  });
  if (error) {
    const message = error.message ?? '';
    if (message.includes('appointment_hold_expired')) return fail(409, 'appointment_hold_expired', 'The temporary booking hold expired. The slot has been released; contact the customer before taking further payment.');
    if (message.includes('drawer_required')) return fail(409, 'drawer_required', 'Open the branch cash drawer before recording cash.');
    if (message.includes('already_paid')) return fail(409, 'already_paid', 'This appointment is already fully paid.');
    if (message.includes('deposit_required')) return fail(409, 'deposit_required', 'The deposit must be received before collecting the remaining balance.');
    if (message.includes('not_found')) return fail(404, 'not_found', 'Appointment not found.');
    if (message.includes('forbidden')) return fail(403, 'forbidden', 'You cannot collect cash for this branch.');
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This request key was already used for a different payment.');
    if (message.includes('physical_cash_confirmation_required')) return fail(400, 'physical_cash_confirmation_required', 'Confirm that the physical cash has been received before posting the payment.');
    if (message.includes('invalid_cash_amount')) return fail(400, 'invalid_cash_amount', 'Cash amount is outside the allowed range.');
    if (message.includes('appointment_not_payable') && pendingHoldWasExpired) {
      return fail(409, 'appointment_hold_expired', 'The temporary booking hold expired. The slot has been released; arrange a refund or create a new booking before taking more cash.');
    }
    if (message.includes('appointment_not_payable')) return fail(409, 'appointment_not_payable', 'This appointment cannot accept a cash payment.');
    console.error('[cash-payment] posting failed:', message);
    return fail(500, 'payment_failed', 'Could not record the cash payment.');
  }
  const payment = Array.isArray(data) ? data[0] : data;
  return ok({
    paymentId: payment.payment_id,
    amountApplied: payment.amount_applied,
    amountReceived: payment.amount_received,
    changeDue: payment.change_due,
    receiptNumber: payment.receipt_number,
    paymentStatus: payment.payment_status,
    appointmentStatus: payment.appointment_status
  }, 201);
}
