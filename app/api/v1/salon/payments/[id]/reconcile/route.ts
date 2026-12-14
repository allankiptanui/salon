import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';
import { queryMpesaStkStatus } from '@/lib/mpesa';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (session.role !== 'admin' && session.role !== 'manager') {
    return fail(403, 'forbidden', 'Only salon managers can query payment status.');
  }
  if (!(await rateLimit(`${session.userId}:mpesa-query`, 10, 60_000))) {
    return fail(429, 'rate_limited', 'Too many status checks. Try again shortly.');
  }

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid payment ID.');

  const db = admin();
  const { data: payment, error } = await db.from('salon_payments')
    .select('id,provider,status,checkout_request_id')
    .eq('id', id).eq('salon_id', session.salonId).in('branch_id', session.branchIds)
    .maybeSingle();
  if (error) {
    console.error('mpesa_query_payment_lookup_failed', error.message);
    return fail(500, 'server_error', 'Could not load the payment record.');
  }
  if (!payment) return fail(404, 'not_found', 'Payment not found.');
  if (payment.provider !== 'mpesa') return fail(400, 'not_mpesa_payment', 'Only M-Pesa payments can be queried.');
  if (payment.status !== 'pending') {
    return ok({ status: payment.status, queried: false, message: `This payment is already ${payment.status}; no provider query was needed.` });
  }
  if (!payment.checkout_request_id) {
    return fail(409, 'checkout_reference_missing', 'This payment has no Safaricom checkout reference yet.');
  }

  try {
    const result = await queryMpesaStkStatus(payment.checkout_request_id);
    const providerStatus = result.resultCode === '0'
      ? 'completed_waiting_for_callback'
      : result.resultCode !== null
        ? 'provider_reported_failure'
        : 'pending';
    const { error: auditError } = await db.from('audit_logs').insert({
      actor_id: session.userId, salon_id: session.salonId,
      action: 'payment.mpesa.stk_query', entity: 'payment', entity_id: payment.id,
      meta: { provider_result_code: result.resultCode, provider_status: providerStatus }
    });
    if (auditError) console.error('mpesa_query_audit_failed', auditError.message);

    return ok({
      status: payment.status,
      providerStatus,
      resultCode: result.resultCode,
      message: providerStatus === 'completed_waiting_for_callback'
        ? 'Safaricom reports the STK request completed. Waiting for the verified callback before changing the payment ledger.'
        : providerStatus === 'provider_reported_failure'
          ? 'Safaricom reports an unsuccessful STK request. The ledger remains unchanged until the callback or operator review.'
          : 'Safaricom has not returned a final transaction result. Check again shortly.'
    });
  } catch {
    console.error('mpesa_stk_query_failed');
    return fail(502, 'mpesa_query_unavailable', 'Safaricom status could not be checked. Try again later.');
  }
}
