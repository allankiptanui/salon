import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.object({
  reason: z.string().trim().min(5).max(500),
  refundReference: z.string().trim().max(100).optional().default('')
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (session.role !== 'admin' && session.role !== 'manager') return fail(403, 'forbidden', 'Only managers and administrators can process salon refunds.');
  if (!(await rateLimit(`${session.userId}:payment-refund`, 10, 60_000))) {
    return fail(429, 'rate_limited', 'Too many refund updates. Try again shortly.');
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid payment ID.');
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Provide a refund reason and, for an in-limit refund, the external refund reference.');

  const db = admin();
  const { error } = await db.rpc('record_salon_payment_refund', {
    p_actor: session.userId,
    p_salon: session.salonId,
    p_payment_id: id,
    p_reason: parsed.data.reason,
    p_refund_reference: parsed.data.refundReference
  });
  if (error) {
    const message = error.message ?? '';
    if (message.includes('refund_limit_exceeded') && session.role === 'manager') {
      const { data: payment, error: paymentError } = await db.from('salon_payments')
        .select('id,branch_id,appointment_id,amount').eq('id',id).eq('salon_id',session.salonId).maybeSingle();
      if(paymentError)return dbFail(paymentError);
      if(!payment)return fail(404,'not_found','Payment not found.');
      if(!session.branchIds.includes(payment.branch_id))return fail(403,'branch_forbidden','You cannot request a refund for a payment outside your assigned branches.');
      const description = [
        `Manager requests admin approval to refund KES ${payment.amount}.`,
        `Payment ID: ${payment.id}`,
        `Appointment ID: ${payment.appointment_id}`,
        `Reason: ${parsed.data.reason}`,
        'No external refund has been initiated. Please review the payment and process the refund if approved.'
      ].join('\n');
      const {data:request,error:requestError}=await db.from('manager_requests').insert({
        salon_id:session.salonId,origin_branch_id:payment.branch_id,submitted_by:session.userId,
        request_type:'other',priority:'high',title:'Refund approval requested',description
      }).select('id,status').single();
      if(requestError)return dbFail(requestError);
      const {error:auditError}=await db.from('audit_logs').insert({
        actor_id:session.userId,salon_id:session.salonId,action:'manager_request.refund.submit',
        entity:'manager_request',entity_id:request.id,meta:{payment_id:payment.id,amount:payment.amount,branch_id:payment.branch_id}
      });
      if(auditError){console.error('[refund-request] audit failed:',auditError.message);return fail(500,'audit_failed','The refund request could not be audited.');}
      return ok({paymentId:id,requestSubmitted:true,requestId:request.id},202);
    }
    if (message.includes('not_found')) return fail(404, 'not_found', 'Payment not found.');
    if (message.includes('cash_refund_requires_drawer')) return fail(409, 'cash_refund_requires_drawer', 'Cash refunds must be processed through the original branch cash drawer.');
    if (message.includes('payment_not_refundable')) return fail(409, 'payment_not_refundable', 'Only a successful payment can be refunded.');
    if (message.includes('forbidden')) return fail(403, 'forbidden', 'You cannot record refunds for this salon or branch.');
    if (message.includes('invalid_refund_details')) return fail(400, 'invalid', 'Check the refund reason and external reference.');
    console.error('payment_refund_record_failed', message);
    return fail(500, 'refund_failed', 'Could not record the refund.');
  }
  return ok({ paymentId: id, status: 'refunded', requestSubmitted:false });
}
