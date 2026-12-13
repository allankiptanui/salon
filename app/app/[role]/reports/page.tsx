import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { addDays, nairobiToday } from '@/lib/salon/dates';
import { change, derive, type Metrics } from '@/lib/salon/metrics';
import { kes } from '@/lib/salon/format';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';

export const dynamic = 'force-dynamic';

export default async function Reports() {
  const s = await requireRole(['manager', 'admin']);
  const today = nairobiToday();
  const { data: raw } = await admin().rpc('dashboard_metrics_for_salon', { p_actor: s.userId, p_salon: s.salonId });
  const m = raw as Metrics | null;
  const d = m ? derive(m) : null;
  const rev = m ? change(m.month.revenue, m.prev_month.revenue) : null;
  return (
    <>
      <PageHeader title="Reports" description="This month at a glance, and a spreadsheet of every appointment in any date range." />
      {m && d && rev && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Revenue this month" value={kes(m.month.revenue)} trend={rev} hint="vs last month" />
          <StatCard label="Completed" value={m.month.completed} hint={`${m.prev_month.completed} last month`} />
          <StatCard label="Average ticket" value={kes(d.avgTicket)} />
          <StatCard label="No-show rate" value={`${d.noShowRate}%`} hint={`${m.month.no_shows} this month`} />
        </div>
      )}
      <h2 className="label mt-10">Download appointments</h2>
      <form method="get" action="/api/v1/reports/appointments" className="card grid max-w-xl gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" className="field" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" className="field" defaultValue={addDays(today, 0)} required /></div>
        <div className="flex items-end"><button className="btn w-full">Download CSV</button></div>
        <p className="help sm:col-span-3">Up to 366 days. Opens in Excel or Google Sheets.</p>
      </form>
      <h2 className="label mt-10">Payments</h2>
      <div className="card max-w-xl text-sm text-muted">Bookings are currently paid at the salon. Online M-Pesa payments and a payments report are the next module; each booking already tracks a paid / unpaid status for it.</div>
    </>
  );
}
