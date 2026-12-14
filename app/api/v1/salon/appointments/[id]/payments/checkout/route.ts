import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('cash'),
    amountReceived: z.number().int().min(1).max(1_000_000),
    confirmedCashReceived: z.literal(true),
  }),
  z.object({
    method: z.enum(['card', 'mpesa']),
    amount: z.number().int().min(1).max(1_000_000),
    reference: z.string().trim().min(3).max(100),
  }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['receptionist', 'manager', 'admin'].includes(session.role)) {
    return fail(403, 'forbidden', 'Only authorized salon staff can complete checkout.');
  }
  if (!(await rateLimit(`${session.userId}:salon-checkout`, 30, 60_000))) {
    return fail(429, 'rate_limited', 'Too many checkout attempts. Try again shortly.');
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment ID.');
  const idempotencyKey = req.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    return fail(400, 'invalid_idempotency_key', 'Provide an Idempotency-Key header.');
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Check the payment method, amount and confirmation details.');
  if (session.role === 'receptionist' && parsed.data.method === 'mpesa') {
    return fail(403, 'payment_method_restricted', 'Reception cannot manually confirm M-Pesa transfers. Ask a manager to verify the provider receipt.');
  }

  const db = admin();
  const { data: appointment, error: appointmentError } = await db.from('appointments')
    .select('id,branch_id').eq('id', id).eq('salon_id', session.salonId).maybeSingle();
  if (appointmentError) {
    console.error('[checkout] appointment lookup failed:', appointmentError.message);
    return fail(500, 'checkout_unavailable', 'Could not verify the appointment.');
  }
  if (!appointment) return fail(404, 'not_found', 'Appointment not found.');
  if (!session.branchIds.includes(appointment.branch_id)) {
    return fail(403, 'branch_forbidden', 'You cannot collect payment for an appointment outside your assigned branches.');
  }

  let drawerSessionId: string | null = null;
  if (parsed.data.method === 'cash') {
    const { data: drawer, error: drawerError } = await db.from('cash_drawer_sessions')
      .select('id').eq('salon_id', session.salonId).eq('branch_id', appointment.branch_id)
      .is('closed_at', null).maybeSingle();
    if (drawerError) return fail(500, 'drawer_unavailable', 'Could not verify the branch cash drawer.');
    if (!drawer) return fail(409, 'drawer_required', 'Open the branch cash drawer before collecting cash.');
    drawerSessionId = drawer.id;
  }

  const { data, error } = await db.rpc('post_salon_checkout_tender', {
    p_actor: session.userId,
    p_salon: session.salonId,
    p_appointment: id,
    p_method: parsed.data.method,
    p_amount: parsed.data.method === 'cash' ? parsed.data.amountReceived : parsed.data.amount,
    p_reference: parsed.data.method === 'cash' ? null : parsed.data.reference,
    p_session: drawerSessionId,
    p_idempotency_key: idempotencyKey,
    p_confirmed_cash: parsed.data.method === 'cash' ? parsed.data.confirmedCashReceived : false,
  });
  if (error) {
    const message = error.message ?? '';
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This request key was already used for a different checkout.');
    if (message.includes('drawer_required')) return fail(409, 'drawer_required', 'Open the branch cash drawer before collecting cash.');
    if (message.includes('already_paid')) return fail(409, 'already_paid', 'This appointment is already fully paid.');
    if (message.includes('appointment_not_payable')) return fail(409, 'appointment_not_payable', 'This appointment cannot accept a payment.');
    if (message.includes('payment_in_progress')) return fail(409, 'payment_in_progress', 'An online M-Pesa payment is still pending. Reconcile it before collecting another tender.');
    if (message.includes('amount_exceeds_balance')) return fail(409, 'amount_exceeds_balance', 'The payment amount is greater than the outstanding balance.');
    if (message.includes('invalid_checkout_tender')) return fail(400, 'invalid_checkout_tender', 'Check the payment method and amount.');
    if (message.includes('forbidden')) return fail(403, 'forbidden', 'You cannot collect payments for this salon or branch.');
    console.error('[checkout] tender posting failed:', message);
    return fail(500, 'checkout_failed', 'Could not complete checkout.');
  }
  const result = Array.isArray(data) ? data[0] : data;
  return ok({
    paymentId: result.payment_id,
    method: result.method,
    amountApplied: result.amount_applied,
    amountReceived: result.amount_received,
    changeDue: result.change_due,
    receiptNumber: result.receipt_number,
    paymentStatus: result.payment_status,
    outstandingBalance: result.outstanding_balance,
  }, 201);
}
