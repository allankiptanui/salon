import { admin } from '@/lib/supabase/admin';
import { fail, guard, ok } from '@/lib/api';

export async function GET(req: Request) {
  const g = await guard('appointment:book', { limit: 20 });
  if ('res' in g) return g.res;
  const appointmentId = new URL(req.url).searchParams.get('appointmentId');
  if (!appointmentId) return fail(400, 'invalid', 'Appointment ID is required.');

  const db = admin();
  const { data: appointment } = await db.from('appointments')
    .select('id,payment_status')
    .eq('id', appointmentId)
    .eq('customer_id', g.s.userId)
    .maybeSingle();
  if (!appointment) return fail(404, 'not_found', 'Appointment was not found.');

  const { data: payment } = await db.from('salon_payments')
    .select('status,mpesa_receipt_number,result_description,amount,created_at')
    .eq('appointment_id', appointmentId)
    .eq('customer_id', g.s.userId)
    .eq('provider', 'mpesa')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return ok({
    paymentStatus: appointment.payment_status,
    transactionStatus: payment?.status ?? null,
    receipt: payment?.mpesa_receipt_number ?? null,
    amount: payment?.amount ?? null,
    message: payment?.result_description ?? null
  });
}
