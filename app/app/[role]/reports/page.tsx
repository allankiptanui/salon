import { requireRole } from '@/lib/session';
import { addDays, nairobiToday } from '@/lib/salon/dates';

export default async function Reports() {
  await requireRole(['manager', 'admin']);
  const today = nairobiToday();
  return (
    <>
      <h1 className="text-2xl font-semibold">Reports</h1>
      <p className="mt-1 text-sm text-muted">Download every appointment in a date range as a spreadsheet (CSV). Up to 366 days.</p>
      <form method="get" action="/api/v1/reports/appointments" className="card mt-6 grid max-w-xl gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" className="field" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" className="field" defaultValue={addDays(today, 0)} required /></div>
        <div className="flex items-end"><button className="btn w-full">Download CSV</button></div>
      </form>
    </>
  );
}
