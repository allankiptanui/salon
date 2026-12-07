import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { StatusActions } from '@/components/status-actions';
import { addDays, fmtDay, fmtTime, nairobiToday } from '@/lib/salon/dates';
import { dayRange } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';
import { QueryErrorState } from '@/components/ui/query-error-state';
import { RefreshAppointments } from '@/components/refresh-appointments';

type StaffScheduleAppointment = {
  id: string; starts_at: string; ends_at: string; status: string; price: number; payment_status: string | null;
  notes: string | null; arrived_at: string | null; service_started_at: string | null; service_ended_at: string | null;
  salon_services: { name: string; duration_min: number } | { name: string; duration_min: number }[] | null;
  profiles: { full_name: string | null; phone: string | null } | { full_name: string | null; phone: string | null }[] | null;
  salon_branches: { name: string } | { name: string }[] | null;
};

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export const dynamic = 'force-dynamic';
const badge: Record<string, string> = {
  pending: 'bg-brand/15 text-brand', confirmed: 'bg-ok/15 text-ok', arrived: 'bg-info/15 text-info', waiting: 'bg-brand/10 text-brand', in_service: 'bg-ok/15 text-ok', completed: 'bg-fg/10 text-muted',
  cancelled: 'bg-danger/10 text-danger', no_show: 'bg-danger/10 text-danger'
};

export default async function Schedule({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const s = await requireRole(['staff']);
  const today = nairobiToday();
  const raw = (await searchParams).date;
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : today;
  const [d0, d1] = dayRange(date);

  const { data, error } = await admin().from('appointments')
    .select('id,starts_at,ends_at,status,price,payment_status,notes,arrived_at,service_started_at,service_ended_at,salon_services!appointments_service_id_fkey(name,duration_min),profiles!customer_id(full_name,phone),salon_branches!appointments_branch_fk(name)')
    .eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId).gte('starts_at', d0).lt('starts_at', d1).order('starts_at');
  if (error) console.error('[staff-schedule] query failed:', error.message);
  const errorMessage = error ? (process.env.NODE_ENV === 'development' ? error.message : 'Your schedule could not be loaded. Please refresh or contact an administrator.') : '';

  return (
    <>
      <PageHeader title="Schedule" actions={<RefreshAppointments />} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link className="btn-ghost !min-h-9 !px-4" href={`/app/staff/schedule?date=${addDays(date, -1)}`}>← Previous</Link>
        <Link className="btn-ghost !min-h-9 !px-4" href="/app/staff/schedule">Today</Link>
        <Link className="btn-ghost !min-h-9 !px-4" href={`/app/staff/schedule?date=${addDays(date, 1)}`}>Next →</Link>
        <span className="ml-2 text-sm text-muted">{fmtDay(date)}{date === today ? ' (today)' : ''}</span>
      </div>

      {errorMessage ? <div className="mt-6"><QueryErrorState title="Schedule unavailable" message={errorMessage} /></div> : !data?.length ? <p className="card mt-6 text-sm text-muted">No appointments on this day.</p> : (
        <ul className="mt-6 space-y-3">
          {((data ?? []) as StaffScheduleAppointment[]).map((a) => (
            <li key={a.id} className={`card ${a.status === 'cancelled' ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{fmtTime(a.starts_at)}–{fmtTime(a.ends_at)} · {firstRelation(a.salon_services)?.name}</p>
                  <p className="mt-1 text-xs text-muted">Booking reference: #{a.id.slice(0, 8).toUpperCase()} · {firstRelation(a.salon_branches)?.name ?? 'Branch'}</p>
                  <p className="mt-1 text-sm">{firstRelation(a.profiles)?.full_name ?? 'Customer'}
                    {firstRelation(a.profiles)?.phone && <> · <a className="text-brand underline" href={`tel:+${firstRelation(a.profiles)?.phone}`}>+{firstRelation(a.profiles)?.phone}</a></>}</p>
                  {a.notes && <p className="mt-1 text-sm text-muted">Note: {a.notes}</p>}
                </div>
                <div className="text-right">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs ${badge[a.status] ?? ''}`}>{a.status.replace('_', ' ')}</span>
                  <p className="mt-1 text-sm">KES {a.price.toLocaleString()}</p>
                </div>
              </div>
              {(a.arrived_at || a.service_started_at || a.service_ended_at) && <div className="mt-3 grid gap-1 text-xs text-muted sm:grid-cols-3">{a.arrived_at && <p>Arrived: {fmtTime(a.arrived_at)}</p>}{a.service_started_at && <p>Service started: {fmtTime(a.service_started_at)}</p>}{a.service_ended_at && <p>Service ended: {fmtTime(a.service_ended_at)}</p>}{a.service_started_at && a.service_ended_at && <p>Actual duration: {Math.max(0, Math.round((new Date(a.service_ended_at).getTime() - new Date(a.service_started_at).getTime()) / 60000))} min</p>}</div>}
              <div className="mt-4"><StatusActions id={a.id} status={a.status} startsAt={a.starts_at} paymentStatus={a.payment_status ?? undefined} /></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
