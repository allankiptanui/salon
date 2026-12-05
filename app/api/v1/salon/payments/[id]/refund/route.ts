import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.object({
  reason: z.string().trim().min(5).max(500),
  refundReference: z.string().trim().min(3).max(100)
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (session.role !== 'admin') return fail(403, 'forbidden', 'Only a salon owner or admin can record a refund.');
  if (!(await rateLimit(`${session.userId}:payment-refund`, 10, 60_000))) {
    return fail(429, 'rate_limited', 'Too many refund updates. Try again shortly.');
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid payment ID.');
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Provide a refund reason and external refund reference.');

  const { error } = await admin().rpc('record_salon_payment_refund', {
    p_actor: session.userId,
    p_salon: session.salonId,
    p_payment_id: id,
    p_reason: parsed.data.reason,
    p_refund_reference: parsed.data.refundReference
  });
  if (error) {
    const message = error.message ?? '';
    if (message.includes('not_found')) return fail(404, 'not_found', 'Payment not found.');
    if (message.includes('payment_not_refundable')) return fail(409, 'payment_not_refundable', 'Only a successful payment can be refunded.');
    if (message.includes('forbidden')) return fail(403, 'forbidden', 'You cannot record refunds for this salon.');
    if (message.includes('invalid_refund_details')) return fail(400, 'invalid', 'Check the refund reason and reference.');
    console.error('payment_refund_record_failed', message);
    return fail(500, 'refund_failed', 'Could not record the refund.');
  }
  return ok({ paymentId: id, status: 'refunded' });
}
