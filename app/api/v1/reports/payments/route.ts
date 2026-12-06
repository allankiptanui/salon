import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { rangeQuery } from '@/lib/salon-schemas';
import { dayRange } from '@/lib/salon/staff';
import { toCsv } from '@/lib/salon/csv';

const MAX_ROWS = 10000;

// Export payments created in the range and refunds recorded in the range.
// The merge is by payment ID so a payment refunded during its creation range appears once.
export async function GET(req: Request) {
  const g = await guard('reports:view', { limit: 10 });
  if ('res' in g) return g.res;

  const parsed = rangeQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a from and to date (max 366 days).');

  const branchParam = new URL(req.url).searchParams.get('branch') ?? '';
  if (branchParam && !g.s.branchIds.includes(branchParam)) return fail(403, 'branch_forbidden', 'You cannot export data for that branch.');
  const branchFilter = branchParam ? [branchParam] : g.s.branchIds;

  const start = dayRange(parsed.data.from)[0];
  const end = dayRange(parsed.data.to)[1];
  const db = admin();
  const columns = 'id,appointment_id,provider,amount,currency,status,mpesa_receipt_number,created_at,completed_at,refund_reference,refund_reason,refunded_at';

  const [created, refunded] = await Promise.all([
    db.from('salon_payments').select(columns, { count: 'exact' })
      .eq('salon_id', g.s.salonId).in('branch_id', branchFilter)
      .gte('created_at', start).lt('created_at', end)
      .order('created_at').limit(MAX_ROWS),
    db.from('salon_payments').select(columns, { count: 'exact' })
      .eq('salon_id', g.s.salonId).in('branch_id', branchFilter).eq('status', 'refunded')
      .gte('refunded_at', start).lt('refunded_at', end)
      .order('refunded_at').limit(MAX_ROWS)
  ]);

  if (created.error || refunded.error) {
    console.error('payment_report_query_failed', created.error?.message ?? refunded.error?.message);
    return fail(500, 'server_error', 'Could not build the payment report. Confirm the Phase 2 payment schema is applied.');
  }
  if ((created.count ?? 0) > MAX_ROWS || (refunded.count ?? 0) > MAX_ROWS) {
    return fail(413, 'report_too_large', 'The selected range contains too many payment records. Choose a shorter date range.');
  }

  const byId = new Map<string, any>();
  for (const payment of [...(created.data ?? []), ...(refunded.data ?? [])]) byId.set(payment.id, payment);
  const rows = [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (rows.length > MAX_ROWS) {
    return fail(413, 'report_too_large', 'The selected range contains more than 10,000 unique payment records. Choose a shorter date range.');
  }

  const local = (value: string | null) => value
    ? new Date(value).toLocaleString('sv-SE', { timeZone: 'Africa/Nairobi' })
    : '';
  const csv = toCsv(
    ['payment_id', 'appointment_id', 'provider', 'amount_kes', 'currency', 'status', 'mpesa_receipt', 'created_at_nairobi', 'completed_at_nairobi', 'refund_reference', 'refund_reason', 'refunded_at_nairobi'],
    rows.map((p) => [p.id, p.appointment_id, p.provider, p.amount, p.currency, p.status,
      p.mpesa_receipt_number, local(p.created_at), local(p.completed_at), p.refund_reference,
      p.refund_reason, local(p.refunded_at)])
  );

  const { error: auditError } = await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'report.export',
    entity: 'salon_payments', meta: { ...parsed.data, branch: branchParam || 'all_authorized', rows: rows.length }
  });
  if (auditError) console.error('payment_report_audit_failed', auditError.message);

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="payments-${parsed.data.from}_${parsed.data.to}.csv"`,
      'Cache-Control': 'no-store'
    }
  });
}
