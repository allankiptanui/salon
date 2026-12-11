import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { dayRange } from '@/lib/salon/staff';
import { fmtTime, nairobiToday } from '@/lib/salon/dates';

type Relation<T> = T | T[] | null;
type BranchName = { name: string };
type ServiceName = { name: string };
type CustomerName = { full_name: string | null; phone: string | null };
type StylistName = { profiles: Relation<{ full_name: string | null }> };
type AppointmentArrival = {
  id: string; branch_id: string; starts_at: string; status: string;
  profiles: Relation<CustomerName>;
  salon_services: Relation<ServiceName>;
  staff_profiles: Relation<StylistName>;
  salon_branches: Relation<BranchName>;
};
type QueueArrival = {
  id: string; branch_id: string; queue_number: number; recipient_name: string;
  customer_name: string; phone_e164: string; status: string; checked_in_at: string;
  salon_branches: Relation<BranchName>;
  salon_services: Relation<ServiceName>;
};
type BranchOption = { id: string; name: string };

function first<T>(value: Relation<T> | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export const dynamic = 'force-dynamic';

export default async function ArrivalsPage({ searchParams }: { searchParams: Promise<{ branch?: string; appointmentsPage?: string; queuePage?: string }> }) {
  const s = await requireRole(['receptionist', 'manager', 'admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch)
    ? sp.branch
    : s.role === 'admin' ? null : s.branchId;
  const appointmentsPage = Math.max(1, Math.min(1000, Number(sp.appointmentsPage) || 1));
  const queuePage = Math.max(1, Math.min(1000, Number(sp.queuePage) || 1));
  const PAGE_SIZE = 50;
  const today = nairobiToday();
  const [start, end] = dayRange(today);
  const db = admin();
  const [branchResult, appointmentsResult, queueResult] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).eq('active', true)
      .in('id', s.branchIds).order('name'),
    (() => {
      let query = db.from('appointments')
        .select('id,branch_id,starts_at,status,profiles!customer_id(full_name,phone),salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name)),salon_branches!appointments_branch_fk(name)', { count: 'exact' })
        .eq('salon_id', s.salonId).gte('starts_at', start).lt('starts_at', end)
        .in('status', ['pending', 'confirmed', 'arrived', 'waiting', 'in_service'])
        .order('starts_at').range((appointmentsPage-1)*PAGE_SIZE,appointmentsPage*PAGE_SIZE-1);
      if (branchId) query = query.eq('branch_id', branchId);
      else if (s.role !== 'admin') query = query.in('branch_id', s.branchIds);
      return query;
    })(),
    (() => {
      let query = db.from('walk_in_queue_entries')
        .select('id,branch_id,queue_number,recipient_name,customer_name,phone_e164,status,checked_in_at,salon_branches!walk_in_queue_branch_salon_fk(name),salon_services!walk_in_queue_service_fk(name)', { count: 'exact' })
        .eq('salon_id', s.salonId).eq('queue_date', today)
        .in('status', ['waiting', 'called', 'offered']).order('queue_number').range((queuePage-1)*PAGE_SIZE,queuePage*PAGE_SIZE-1);
      if (branchId) query = query.eq('branch_id', branchId);
      else if (s.role !== 'admin') query = query.in('branch_id', s.branchIds);
      return query;
    })()
  ]);
  const queryError = branchResult.error ?? appointmentsResult.error ?? queueResult.error;
  if (queryError) console.error('[arrivals] workspace query failed:', queryError.message);
  const appointments = (appointmentsResult.data ?? []) as unknown as AppointmentArrival[];
  const queue = (queueResult.data ?? []) as unknown as QueueArrival[];
  const branches = (branchResult.data ?? []) as BranchOption[];
  const appointmentParams = new URLSearchParams({ from: today, to: today });
  if (branchId) appointmentParams.set('branch', branchId);
  const appointmentHref = `/app/${s.role}/bookings?${appointmentParams.toString()}`;
const appointmentCount = appointmentsResult.count ?? appointments.length;
  const queueCount = queueResult.count ?? queue.length;
  const queueHref = `/app/${s.role}/queue${branchId ? `?branch=${encodeURIComponent(branchId)}` : ''}`;
  const appointmentsPages = Math.max(1,Math.ceil(appointmentCount/PAGE_SIZE));
  const queuePages = Math.max(1,Math.ceil(queueCount/PAGE_SIZE));
  const pageHref = (key:'appointmentsPage'|'queuePage',page:number) => { const params=new URLSearchParams();if(branchId)params.set('branch',branchId);if(appointmentsPage>1||key==='appointmentsPage')params.set('appointmentsPage',String(key==='appointmentsPage'?page:appointmentsPage));if(queuePage>1||key==='queuePage')params.set('queuePage',String(key==='queuePage'?page:queuePage));return `/app/${s.role}/arrivals?${params.toString()}`; };

  return (
    <>
      <PageHeader title="Arrivals workspace" description={`One view of today's scheduled appointments and QR walk-ins · Nairobi time · ${today}`} />
      {branches.length > 1 && (
        <form method="get" className="mb-5 flex flex-wrap items-end gap-2">
          <label className="text-sm">Branch
            <select className="field mt-1" name="branch" defaultValue={branchId ?? ''}>
              {s.role === 'admin' && <option value="">All branches</option>}
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </label>
          <button className="btn-ghost">Apply branch</button>
        </form>
      )}
      {queryError && <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some arrival information could not be loaded. Refresh the page or contact an administrator.</p>}
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Link href={appointmentHref} className="card block hover:border-brand/40">
          <p className="text-xs text-muted">Scheduled appointments</p>
          <p className="mt-1 text-2xl font-semibold">{appointmentCount}</p>
          <p className="mt-1 text-xs text-muted">Open appointment records and arrival actions</p>
        </Link>
        <Link href={queueHref} className="card block hover:border-brand/40">
          <p className="text-xs text-muted">Active QR walk-ins</p>
          <p className="mt-1 text-2xl font-semibold">{queueCount}</p>
          <p className="mt-1 text-xs text-muted">Call customers, offer appointment slots and manage queue status</p>
        </Link>
      </div>
      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Scheduled arrivals</h2>
          <Link href={appointmentHref} className="btn-ghost btn-sm">Manage appointments</Link>
        </div>
        <p className="mb-2 text-xs text-muted">Showing {appointments.length} of {appointmentCount} · Page {appointmentsPage} of {appointmentsPages}</p>
        {!queryError && !appointments.length ? <EmptyState title="No scheduled appointments today" text="New bookings will appear here." /> : (
          <ul className="space-y-2">
            {appointments.map((appointment) => (
              <li key={appointment.id} className="card flex flex-wrap items-center justify-between gap-3 !py-3">
                <div>
                  <p className="font-medium">{fmtTime(appointment.starts_at)} · {first(appointment.salon_services)?.name ?? 'Service'}</p>
                  <p className="text-sm text-muted">{first(appointment.profiles)?.full_name ?? 'Customer'} · {first(appointment.staff_profiles)?.profiles ? first(first(appointment.staff_profiles)?.profiles)?.full_name ?? 'Stylist' : 'Stylist'}</p>
                  <p className="text-xs text-muted">{first(appointment.salon_branches)?.name ?? 'Branch'} · #{appointment.id.slice(0, 8).toUpperCase()}</p>
                </div>
                <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium capitalize">{appointment.status.replaceAll('_', ' ')}</span>
              </li>
            ))}
          </ul>
        )}
        {appointmentsPages>1&&<nav aria-label="Scheduled arrivals pages" className="mt-3 flex items-center justify-between gap-3 text-sm">
          {appointmentsPage>1?<Link className="btn-ghost btn-sm" href={pageHref('appointmentsPage',appointmentsPage-1)}>Previous appointments</Link>:<span/>}
          {appointmentsPage<appointmentsPages&&<Link className="btn-ghost btn-sm" href={pageHref('appointmentsPage',appointmentsPage+1)}>Next appointments</Link>}
        </nav>}
      </section>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">QR walk-in arrivals</h2>
          <div className="flex gap-2">
            <Link href={`/app/${s.role}/walk-ins${branchId ? `?branch=${encodeURIComponent(branchId)}` : ''}`} className="btn-ghost btn-sm">Create walk-in booking</Link>
            <Link href={queueHref} className="btn-ghost btn-sm">Manage queue</Link>
          </div>
        </div>
        <p className="mb-2 text-xs text-muted">Showing {queue.length} of {queueCount} · Page {queuePage} of {queuePages}</p>
        {!queryError && !queue.length ? <EmptyState title="No active QR walk-ins" text="Customers who scan a branch QR and join the queue will appear here." /> : (
          <ul className="space-y-2">
            {queue.map((entry) => (
              <li key={entry.id} className="card flex flex-wrap items-center justify-between gap-3 !py-3">
                <div>
                  <p className="font-medium">W-{String(entry.queue_number).padStart(3, '0')} · {entry.recipient_name}</p>
                  <p className="text-sm text-muted">{entry.customer_name} · {entry.phone_e164}</p>
                  <p className="text-xs text-muted">{first(entry.salon_services)?.name ?? 'Service'} · {first(entry.salon_branches)?.name ?? 'Branch'}</p>
                </div>
                <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium capitalize">{entry.status.replaceAll('_', ' ')}</span>
              </li>
            ))}
          </ul>
        )}
        {queuePages>1&&<nav aria-label="QR walk-in arrivals pages" className="mt-3 flex items-center justify-between gap-3 text-sm">
          {queuePage>1?<Link className="btn-ghost btn-sm" href={pageHref('queuePage',queuePage-1)}>Previous walk-ins</Link>:<span/>}
          {queuePage<queuePages&&<Link className="btn-ghost btn-sm" href={pageHref('queuePage',queuePage+1)}>Next walk-ins</Link>}
        </nav>}
      </section>
    </>
  );
}
