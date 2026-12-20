import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.object({
  method: z.enum(['card', 'mpesa']),
  reference: z.string().trim().max(100).optional()
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['receptionist', 'admin', 'manager'].includes(session.role)) {
    return fail(403, 'forbidden', 'Only authorized reception and management staff can record balance payments.');
  }
  if (!(await rateLimit(`${session.userId}:balance-payment`, 20, 60_000))) {
    return fail(429, 'rate_limited', 'Too many payment updates. Try again shortly.');
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment ID.');
  const idempotencyKey = req.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    return fail(400, 'invalid_idempotency_key', 'Provide an Idempotency-Key header.');
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a valid payment method.');
  // Receptionists may record a card settlement at the desk. M-Pesa balance
  // recording stays restricted to management while provider acceptance is held.
  if (session.role === 'receptionist' && parsed.data.method !== 'card') {
    return fail(403, 'payment_method_restricted', 'Reception can record card balances here. Escalate other non-cash settlements to a manager.');
  }
  if (parsed.data.method === 'mpesa' && (parsed.data.reference?.length ?? 0) < 5) {
    return fail(400, 'mpesa_receipt_required', 'Enter the M-Pesa receipt number.');
  }

  const db = admin();
  const { data: appointment, error: appointmentError } = await db.from('appointments')
    .select('branch_id').eq('id',id).eq('salon_id',session.salonId).maybeSingle();
  if (appointmentError) return fail(500, 'server_error', 'Could not verify appointment access.');
  if (!appointment) return fail(404, 'not_found', 'Appointment not found.');
  if (!session.branchIds.includes(appointment.branch_id)) {
    return fail(403, 'branch_forbidden', 'You cannot record balance payments outside your assigned branches.');
  }

  const { data, error } = await db.rpc('record_salon_balance_payment', {
    p_actor: session.userId,
    p_salon: session.salonId,
    p_appointment: id,
    p_method: parsed.data.method,
    p_reference: parsed.data.reference ?? null,
    p_idempotency_key: idempotencyKey
  });
  if (error) {
    const message = error.message ?? '';
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This idempotency key was already used for a different payment operation.');
    if (message.includes('deposit_required')) return fail(409, 'deposit_required', 'The required deposit must be received before the balance can be settled.');
    if (message.includes('already_paid')) return fail(409, 'already_paid', 'This appointment is already fully paid.');
    if (message.includes('not_found')) return fail(404, 'not_found', 'Appointment not found.');
    if (message.includes('branch_forbidden')) return fail(403, 'branch_forbidden', 'You cannot record balance payments outside your assigned branches.');
    if (message.includes('forbidden')) return fail(403, 'forbidden', 'You cannot record payments for this salon.');
    if (message.includes('invalid_payment_method') || message.includes('mpesa_receipt_required')) return fail(400, 'invalid', 'Check the payment method and reference.');
    console.error('balance_payment_record_failed', message);
    return fail(500, 'payment_failed', 'Could not record the balance payment.');
  }
  return ok(Array.isArray(data) ? data[0] : data, 201);
}
