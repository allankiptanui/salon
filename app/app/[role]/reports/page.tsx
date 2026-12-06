import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { nairobiToday } from '@/lib/salon/dates';
import { change, derive, type Metrics } from '@/lib/salon/metrics';
import { dayRange, monthStart } from '@/lib/salon/staff';
import { kes } from '@/lib/salon/format';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { ReportExportActions } from '@/components/report-export-actions';

export const dynamic = 'force-dynamic';

type PaymentRow = {
  amount: number;
  status: string;
  provider: string;
  created_at: string;
};
type RefundRow = {
  amount: number;
  refunded_at: string | null;
};
type PendingPaymentRow = { amount: number };

const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + row.amount, 0);
const localDay = (value: string) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(value));

export default async function Reports({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['manager', 'admin']);
  const sp = await searchParams;
  const branchId = sp.branch !== undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : (s.role === 'manager' ? s.branchId : '');
  const today = nairobiToday();
  const start = monthStart(today);
  const end = dayRange(today)[1];
  const db = admin();
  const branchFilter = branchId ? [branchId] : s.branchIds;
  const [{ data: raw }, paymentsResult, refundsResult, pendingResult, {data:branches,error:branchError}] = await Promise.all([
    branchId ? db.rpc('dashboard_metrics_for_branch', { p_actor: s.userId, p_salon: s.salonId, p_branch: branchId }) : db.rpc('dashboard_metrics_for_salon', { p_actor: s.userId, p_salon: s.salonId }),
    db.from('salon_payments')
      .select('amount,status,provider,created_at', { count: 'exact' })
      .eq('salon_id', s.salonId).in('branch_id', branchFilter)
      .gte('created_at', start).lt('created_at', end)
      .order('created_at', { ascending: false }).limit(10000),
    db.from('salon_payments')
      .select('amount,provider,refunded_at', { count: 'exact' })
      .eq('salon_id', s.salonId).in('branch_id', branchFilter).eq('status', 'refunded')
      .gte('refunded_at', start).lt('refunded_at', end)
      .order('refunded_at', { ascending: false }).limit(10000),
    db.from('salon_payments').select('amount')
      .eq('salon_id', s.salonId).in('branch_id', branchFilter)
      .in('status', ['pending', 'initiating']).limit(10000),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name')
  ]);
  const m = raw as Metrics | null;
  const d = m ? derive(m) : null;
  const rev = m ? change(m.month.revenue, m.prev_month.revenue) : null;
  const payments = (paymentsResult.data ?? []) as PaymentRow[];
  const refunds = (refundsResult.data ?? []) as RefundRow[];
  const pendingPayments = (pendingResult.data ?? []) as PendingPaymentRow[];
  const paymentReportError = paymentsResult.error || refundsResult.error || pendingResult.error || branchError;
  const gross = sum(payments.filter((p) => p.status === 'succeeded' || p.status === 'refunded'));
  const refunded = sum(refunds);
  const net = gross - refunded;
  const pending = sum(pendingPayments);

  const daily = new Map<string, { gross: number; refunds: number; count: number }>();
  for (const payment of payments) {
    if (payment.status !== 'succeeded' && payment.status !== 'refunded') continue;
    const day = localDay(payment.created_at);
    const entry = daily.get(day) ?? { gross: 0, refunds: 0, count: 0 };
    entry.gross += payment.amount;
    entry.count += 1;
    daily.set(day, entry);
  }
  for (const refund of refunds) {
    if (!refund.refunded_at) continue;
    const day = localDay(refund.refunded_at);
    const entry = daily.get(day) ?? { gross: 0, refunds: 0, count: 0 };
    entry.refunds += refund.amount;
    daily.set(day, entry);
  }
  const dailyRows = [...daily.entries()].sort(([a], [b]) => b.localeCompare(a));

  return (
    <>
      <PageHeader title="Reports" description={branchId ? 'All report KPIs and payment activity are filtered to the selected branch.' : 'Report KPIs and payment activity cover your authorised branches.'} />
      <ReportExportActions title={branchId ? 'Branch management report' : 'Salon management report'}
        metrics={[
          {label:'Completed service value',value:m?kes(m.month.revenue):'Unavailable'},
          {label:'Completed appointments',value:m?String(m.month.completed):'Unavailable'},
          {label:'Average ticket',value:d?kes(d.avgTicket):'Unavailable'},
          {label:'No-show rate',value:d?String(d.noShowRate)+'%':'Unavailable'},
          {label:'Net payment collections',value:kes(net)}
        ]}
        rows={dailyRows.slice(0,20).map(([day,values])=>({label:day,value:'Gross '+kes(values.gross)+' · Refunds '+kes(values.refunds)+' · Net '+kes(values.gross-values.refunds)}))} />
      {(branches ?? []).length > 1 && <form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">{s.role === 'admin' ? 'All branches' : 'All assigned branches'}</option>{(branches ?? []).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply branch</button></form>}
      {m && d && rev && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Appointment revenue" value={kes(m.month.revenue)} trend={rev} hint="vs last month" />
          <StatCard label="Completed" value={m.month.completed} hint={`${m.prev_month.completed} last month`} />
          <StatCard label="Average ticket" value={kes(d.avgTicket)} />
          <StatCard label="No-show rate" value={`${d.noShowRate}%`} hint={`${m.month.no_shows} this month`} />
        </div>
      )}

      <h2 className="label mt-10">Download appointments</h2>
      <form method="get" action="/api/v1/reports/appointments" className="card grid max-w-xl gap-3 sm:grid-cols-3">
        {branchId && <input type="hidden" name="branch" value={branchId} />}
        <div><label className="label" htmlFor="appointments-from">From</label><input id="appointments-from" type="date" name="from" className="field" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
        <div><label className="label" htmlFor="appointments-to">To</label><input id="appointments-to" type="date" name="to" className="field" defaultValue={today} required /></div>
        <div className="flex items-end"><button className="btn w-full">Download CSV</button></div>
        <p className="help sm:col-span-3">Up to 366 days. Opens in Excel or Google Sheets.</p>
      </form>

      <h2 className="label mt-10">Payments this month</h2>
      {paymentReportError ? (
        <p role="status" className="card text-sm text-muted">Payment reporting is not available until the Phase 2 payment schema is fully applied and verified in this database.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Gross receipts" value={kes(gross)} hint="Successful and subsequently refunded payments" />
            <StatCard label="Refunds recorded" value={kes(refunded)} />
            <StatCard label="Net collected" value={kes(net)} />
            <StatCard label="Pending payments" value={kes(pending)} hint="All outstanding STK attempts" />
          </div>
          <form method="get" action="/api/v1/reports/payments" className="card mt-4 grid max-w-xl gap-3 sm:grid-cols-3">
            {branchId && <input type="hidden" name="branch" value={branchId} />}
            <div><label className="label" htmlFor="payments-from">From</label><input id="payments-from" type="date" name="from" className="field" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
            <div><label className="label" htmlFor="payments-to">To</label><input id="payments-to" type="date" name="to" className="field" defaultValue={today} required /></div>
            <div className="flex items-end"><button className="btn w-full">Download payments CSV</button></div>
            <p className="help sm:col-span-3">Includes payments created or refunded in the selected Nairobi date range. Maximum 366 days and 10,000 unique payment records.</p>
          </form>
          <h3 className="label mt-6">Daily payment activity</h3>
          {dailyRows.length === 0 ? (
            <div className="card text-sm text-muted">No payment activity recorded this month.</div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b border-line text-muted"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Receipts</th><th className="py-2 pr-3">Refunds</th><th className="py-2">Net</th></tr></thead>
                <tbody>
                  {dailyRows.map(([day, values]) => (
                    <tr key={day} className="border-b border-line last:border-0">
                      <td className="py-2 pr-3">{day}</td>
                      <td className="py-2 pr-3">{kes(values.gross)}</td>
                      <td className="py-2 pr-3">{kes(values.refunds)}</td>
                      <td className="py-2">{kes(values.gross - values.refunds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
