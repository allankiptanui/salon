import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { StatusActions } from '@/components/status-actions';
import { RecordBalancePayment } from '@/components/record-balance-payment';
import { PaymentHistory } from '@/components/payment-history';
import { fmtDateTime } from '@/lib/salon/dates';
import { dayRange } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { kes } from '@/lib/salon/format';

export const dynamic = 'force-dynamic';
const PAGE = 20;
const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export default async function Bookings({ searchParams, params }: { searchParams: Promise<Record<string, string | undefined>>; params: Promise<{ role: string }> }) {
  const s = await requireRole(['staff', 'manager', 'admin']);
  const { role } = await params;
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? '') ? sp.status! : '';
  const staff = UUID.test(sp.staff ?? '') ? sp.staff! : '';
  const from = DATE.test(sp.from ?? '') ? sp.from! : '';
  const to = DATE.test(sp.to ?? '') ? sp.to! : '';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();

  let q = db.from('appointments')
    .select('id,starts_at,status,price,payment_status,notes,salon_services(name),profiles!customer_id(full_name,phone),staff_profiles(profiles(full_name))', { count: 'exact' }).eq('salon_id', s.salonId);
  if (s.role === 'staff') q = q.eq('staff_id', s.userId).eq('branch_id', s.branchId);
  if (status) q = q.eq('status', status);
  if (staff) q = q.eq('staff_id', staff);
  if (from) q = q.gte('starts_at', dayRange(from)[0]);
  if (to) q = q.lt('starts_at', dayRange(to)[1]);
  const [{ data, count }, { data: stylists }] = await Promise.all([
    q.order('starts_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    (s.role === 'staff' ? Promise.resolve({ data: [] as any[] }) : db.from('staff_profiles').select('user_id,profiles(full_name)').eq('salon_id', s.salonId))
  ]);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams(); if (status) u.set('status', status); if (staff) u.set('staff', staff);
    if (from) u.set('from', from); if (to) u.set('to', to); u.set('page', String(p));
    return `/app/${role}/bookings?${u}`;
  };

  return (
    <>
      <PageHeader title="Bookings" description={s.role === "staff" ? "View your assigned bookings and appointment history." : "Search, filter and update every appointment."} actions={<Link href={`/app/${role}/calendar`} className="btn-ghost">Calendar view</Link>} />
      <form className="card grid gap-3 sm:grid-cols-5" method="get">
        <div><label className="label">Status</label><select name="status" className="field" defaultValue={status}><option value="">All</option>{STATUSES.map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select></div>
        {s.role !== 'staff' && <div><label className="label">Stylist</label><select name="staff" className="field" defaultValue={staff}><option value="">All</option>{(stylists ?? []).map((x: any) => <option key={x.user_id} value={x.user_id}>{x.profiles?.full_name ?? 'Stylist'}</option>)}</select></div>}
        <div><label className="label">From</label><input type="date" name="from" className="field" defaultValue={from} /></div>
        <div><label className="label">To</label><input type="date" name="to" className="field" defaultValue={to} /></div>
        <div className="flex items-end gap-2"><button className="btn !min-h-11">Filter</button><Link href={`/app/${role}/bookings`} className="btn-ghost">Clear</Link></div>
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} result{count === 1 ? '' : 's'}</p>

      {!data?.length ? <div className="mt-4"><EmptyState title="No bookings match" text="Try clearing a filter." /></div> : (
        <ul className="mt-4 space-y-3">
          {data.map((a: any) => (
            <li key={a.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{a.salon_services?.name} · {fmtDateTime(a.starts_at)}</p>
                  <p className="mt-1 text-sm">{a.profiles?.full_name ?? 'Customer'}{a.profiles?.phone && <> · +{a.profiles.phone}</>} <span className="text-muted">with {a.staff_profiles?.profiles?.full_name ?? 'Stylist'}</span></p>
                  {a.notes && <p className="mt-1 text-sm text-muted">Note: {a.notes}</p>}
                </div>
                <div className="text-right"><StatusBadge status={a.status} /><p className="mt-1 text-sm">{kes(a.price)}</p></div>
              </div>
              <div className="mt-2 text-xs text-muted">Payment: {a.payment_status === 'paid' ? 'Paid in full' : a.payment_status === 'deposit_paid' ? '30% deposit received' : a.payment_status === 'refunded' ? 'Refund recorded' : 'Deposit outstanding'}</div>
              {a.payment_status === 'deposit_paid' && <RecordBalancePayment appointmentId={a.id} />}
              <PaymentHistory appointmentId={a.id} canRefund={role === 'admin'} canReconcile={role === 'admin' || role === 'manager'} />
              <div className="mt-3"><StatusActions id={a.id} status={a.status} startsAt={a.starts_at} /></div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pages={pages} href={link} />
    </>
  );
}
