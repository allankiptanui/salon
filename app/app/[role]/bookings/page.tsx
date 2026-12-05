import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { StatusActions } from '@/components/status-actions';
import { fmtDateTime } from '@/lib/salon/dates';
import { dayRange } from '@/lib/salon/staff';

export const dynamic = 'force-dynamic';
const PAGE = 20;
const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const badge: Record<string, string> = {
  pending: 'bg-brand/15 text-brand', confirmed: 'bg-ok/15 text-ok', completed: 'bg-fg/10 text-muted',
  cancelled: 'bg-danger/10 text-danger', no_show: 'bg-danger/10 text-danger'
};

export default async function Bookings({ searchParams, params }: { searchParams: Promise<Record<string, string | undefined>>; params: Promise<{ role: string }> }) {
  await requireRole(['manager', 'admin']);
  const { role } = await params;
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? '') ? sp.status! : '';
  const staff = UUID.test(sp.staff ?? '') ? sp.staff! : '';
  const from = DATE.test(sp.from ?? '') ? sp.from! : '';
  const to = DATE.test(sp.to ?? '') ? sp.to! : '';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();

  let q = db.from('appointments')
    .select('id,starts_at,status,price,notes,salon_services(name),profiles!customer_id(full_name,phone),staff_profiles(profiles(full_name))', { count: 'exact' });
  if (status) q = q.eq('status', status);
  if (staff) q = q.eq('staff_id', staff);
  if (from) q = q.gte('starts_at', dayRange(from)[0]);
  if (to) q = q.lt('starts_at', dayRange(to)[1]);
  const [{ data, count }, { data: stylists }] = await Promise.all([
    q.order('starts_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    db.from('staff_profiles').select('user_id,profiles(full_name)')
  ]);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams(); if (status) u.set('status', status); if (staff) u.set('staff', staff);
    if (from) u.set('from', from); if (to) u.set('to', to); u.set('page', String(p));
    return `/app/${role}/bookings?${u}`;
  };

  return (
    <>
      <h1 className="text-2xl font-semibold">Bookings</h1>
      <form className="card mt-6 grid gap-3 sm:grid-cols-5" method="get">
        <div><label className="label">Status</label><select name="status" className="field" defaultValue={status}><option value="">All</option>{STATUSES.map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select></div>
        <div><label className="label">Stylist</label><select name="staff" className="field" defaultValue={staff}><option value="">All</option>{(stylists ?? []).map((x: any) => <option key={x.user_id} value={x.user_id}>{x.profiles?.full_name ?? 'Stylist'}</option>)}</select></div>
        <div><label className="label">From</label><input type="date" name="from" className="field" defaultValue={from} /></div>
        <div><label className="label">To</label><input type="date" name="to" className="field" defaultValue={to} /></div>
        <div className="flex items-end gap-2"><button className="btn !min-h-11">Filter</button><Link href={`/app/${role}/bookings`} className="btn-ghost">Clear</Link></div>
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} result{count === 1 ? '' : 's'}</p>

      {!data?.length ? <p className="card mt-4 text-sm text-muted">No bookings match.</p> : (
        <ul className="mt-4 space-y-3">
          {data.map((a: any) => (
            <li key={a.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{a.salon_services?.name} · {fmtDateTime(a.starts_at)}</p>
                  <p className="mt-1 text-sm">{a.profiles?.full_name ?? 'Customer'}{a.profiles?.phone && <> · +{a.profiles.phone}</>} <span className="text-muted">with {a.staff_profiles?.profiles?.full_name ?? 'Stylist'}</span></p>
                  {a.notes && <p className="mt-1 text-sm text-muted">Note: {a.notes}</p>}
                </div>
                <div className="text-right"><span className={`rounded-full px-2.5 py-0.5 text-xs ${badge[a.status] ?? ''}`}>{a.status.replace('_', ' ')}</span><p className="mt-1 text-sm">KES {a.price.toLocaleString()}</p></div>
              </div>
              <div className="mt-3"><StatusActions id={a.id} status={a.status} startsAt={a.starts_at} /></div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-ghost" href={link(page - 1)}>Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-ghost" href={link(page + 1)}>Next</Link> : <span />}
        </div>
      )}
    </>
  );
}
