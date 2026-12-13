import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { can } from '@/lib/permissions';
import { dayRange } from '@/lib/salon/staff';
import { fmtTime, nairobiToday } from '@/lib/salon/dates';
import { DOW_SHORT, groupByDay, isView, monthGrid, monthOf, stepDate, viewRange, viewTitle, weekDays, type View } from '@/lib/salon/calendar';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { StatusActions } from '@/components/status-actions';
import { RefreshAppointments } from '@/components/refresh-appointments';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryErrorState } from '@/components/ui/query-error-state';

export const dynamic = 'force-dynamic';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chip: Record<string, string> = {
  pending: 'border-gold/50 bg-gold/15 text-fg', confirmed: 'border-ok/40 bg-ok/10 text-fg', completed: 'border-line bg-fg/5 text-muted',
  cancelled: 'border-line bg-transparent text-muted line-through', no_show: 'border-danger/40 bg-danger/10 text-muted'
};

type BranchFilterRow = { id: string; name: string };
type StaffFilterRow = { user_id: string; profiles: { full_name: string | null } | null };
type ServiceFilterRow = { id: string; name: string; branch_id: string | null };
type StaffServiceLinkRow = { staff_id: string };
type Appt = { id: string; starts_at: string; ends_at: string; status: string; price: number; salon_services: { name: string; duration_min: number } | null; profiles: { full_name: string | null } | null; staff_profiles: { profiles: { full_name: string | null } | null } | null };

export default async function CalendarPage({ params, searchParams }: { params: Promise<{ role: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireRole(['staff', 'receptionist', 'manager', 'admin']);
  const { role } = await params;
  if (role !== s.role) notFound();
  const sp = await searchParams;
  const today = nairobiToday();
  const view: View = isView(sp.view) ? sp.view : 'week';
  const date = DATE.test(sp.date ?? '') ? sp.date! : today;
  const all = can(s.role, 'appointment:read_all') || s.role === 'receptionist';
  const branchId = sp.branch !== undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : (['manager', 'receptionist'].includes(s.role) ? s.branchId : '');
  const staffFilter = all && UUID.test(sp.staff ?? '') ? sp.staff! : '';
  const serviceFilter = UUID.test(sp.service ?? '') ? sp.service! : '';
  const [first, last] = viewRange(view, date);

  const db = admin();
  let q = db.from('appointments')
    .select('id,starts_at,ends_at,status,price,salon_services!appointments_service_id_fkey(name,duration_min),profiles!customer_id(full_name),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))')
    .eq('salon_id', s.salonId).gte('starts_at', dayRange(first)[0]).lt('starts_at', dayRange(last)[1]).order('starts_at').limit(1500);
  if (s.role === 'staff') q = q.eq('branch_id', s.branchId).eq('staff_id', s.userId);
  else if (s.role === 'manager' || s.role === 'receptionist') q = branchId ? q.eq('branch_id',branchId) : q.in('branch_id', s.branchIds);
  else if (s.role === 'admin' && branchId) q = q.eq('branch_id',branchId);
  if (staffFilter) q = q.eq('staff_id', staffFilter);
  if (serviceFilter) q = q.eq('service_id', serviceFilter);
  const [{ data, error: appointmentsError }, { data: stylistRows, error: stylistsError }, { data: branches, error: branchesError }, { data: serviceRows, error: servicesError }] = await Promise.all([q, all ? db.from('staff_profiles').select('user_id,profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id', s.salonId).in('branch_id', branchId ? [branchId] : s.branchIds) : Promise.resolve({ data: [] as StaffFilterRow[], error: null }), db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name'), db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name')]);
  const visibleServices = ((serviceRows ?? []) as ServiceFilterRow[]).filter((x) => !x.branch_id || (branchId ? x.branch_id === branchId : s.branchIds.includes(x.branch_id)));
  const { data: eligibleLinks, error: eligibleError } = serviceFilter
    ? await db.from('staff_services').select('staff_id').eq('salon_id',s.salonId).eq('service_id',serviceFilter)
    : { data: null, error: null };
  const eligibleIds = eligibleLinks ? new Set((eligibleLinks as StaffServiceLinkRow[]).map((x) => x.staff_id)) : null;
  const stylists = ((stylistRows ?? []) as StaffFilterRow[]).filter((x) => !eligibleIds || eligibleIds.has(x.user_id));
  if (appointmentsError) console.error('[calendar] appointment query failed:', appointmentsError.message);
  if (stylistsError) console.error('[calendar] stylist query failed:', stylistsError.message);
  if (servicesError || eligibleError) console.error('[calendar] filter options failed:', servicesError?.message, eligibleError?.message);
  const queryError = appointmentsError ?? stylistsError ?? branchesError ?? servicesError ?? eligibleError;
  const errorMessage = queryError ? (process.env.NODE_ENV === 'development' ? queryError.message : 'Calendar appointments could not be loaded. Please refresh or contact an administrator.') : '';
  const byDay = groupByDay((data ?? []) as unknown as Appt[]);

  const href = (v: View, d: string) => {
    const u = new URLSearchParams({ view: v, date: d }); if (branchId) u.set('branch',branchId); if (staffFilter) u.set('staff', staffFilter); if (serviceFilter) u.set('service', serviceFilter);
    return `/app/${role}/calendar?${u}`;
  };
  const who = (a: Appt) => (all ? `${a.profiles?.full_name ?? 'Customer'} · ${a.staff_profiles?.profiles?.full_name ?? 'Stylist'}` : a.profiles?.full_name ?? 'Customer');
  const Chip = ({ a }: { a: Appt }) => (
    <li className={`rounded-lg border px-2 py-1 text-xs ${chip[a.status] ?? ''}`}>
      <span className="font-medium">{fmtTime(a.starts_at)}–{fmtTime(a.ends_at)}</span> {a.salon_services?.name} <span className="text-muted">({a.salon_services?.duration_min ?? 0} min)</span> <span className="text-muted">· {who(a)}</span>
    </li>
  );
  const total = (data ?? []).length;

  return (
    <>
      <PageHeader title="Calendar" description={s.role === 'receptionist' ? 'Read-only appointment calendar for your assigned branches.' : all ? 'Every stylist, every booking.' : 'Your bookings.'} actions={<RefreshAppointments />} />
      {errorMessage && <div className="mb-4"><QueryErrorState title="Calendar unavailable" message={errorMessage} /></div>}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={href(view, stepDate(view, date, -1))} aria-label="Previous" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-card hover:bg-champagne"><ChevronLeft size={18} aria-hidden /></Link>
          <Link href={href(view, today)} className="btn-ghost btn-sm">Today</Link>
          <Link href={href(view, stepDate(view, date, 1))} aria-label="Next" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-card hover:bg-champagne"><ChevronRight size={18} aria-hidden /></Link>
          <h2 className="ml-2 font-display text-2xl font-semibold" aria-live="polite">{viewTitle(view, date)}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {all && (
            <form method="get" className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="view" value={view} /><input type="hidden" name="date" value={date} />
              {(branches ?? []).length > 1 && <><label className="sr-only" htmlFor="cal-branch">Branch</label><select id="cal-branch" name="branch" defaultValue={branchId} className="field !min-h-10 !w-auto text-sm"><option value="">{s.role === 'admin' ? 'All branches' : 'All assigned branches'}</option>{((branches ?? []) as BranchFilterRow[]).map((b)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></>}
              <label className="sr-only" htmlFor="cal-service">Service</label>
              <select id="cal-service" name="service" defaultValue={serviceFilter} className="field !min-h-10 !w-auto text-sm"><option value="">All services</option>{visibleServices.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <label className="sr-only" htmlFor="cal-staff">Qualified stylist</label>
              <select id="cal-staff" name="staff" defaultValue={staffFilter} className="field !min-h-10 !w-auto text-sm"><option value="">{serviceFilter ? 'All qualified stylists' : 'All stylists'}</option>{stylists.map((x) => <option key={x.user_id} value={x.user_id}>{x.profiles?.full_name ?? 'Stylist'}</option>)}</select>
              <button className="btn-ghost btn-sm">Apply</button>
            </form>
          )}
          <nav aria-label="Calendar view" className="flex rounded-full border border-line bg-card p-1 text-sm">
            {(['day', 'week', 'month'] as View[]).map((v) => (
              <Link key={v} href={href(v, date)} aria-current={v === view ? 'page' : undefined} className={`rounded-full px-4 py-1.5 capitalize ${v === view ? 'bg-ink text-ink-fg' : 'text-muted hover:text-fg'}`}>{v}</Link>
            ))}
          </nav>
        </div>
      </div>

      {!errorMessage && view === 'month' && (
        <>
          <div className="hidden md:block">
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border border-line bg-line">
              {DOW_SHORT.map((d) => <div key={d} className="bg-champagne/50 px-2 py-2 text-xs uppercase tracking-wider text-muted">{d}</div>)}
              {monthGrid(monthOf(date)).map((c) => {
                const items = byDay.get(c.date) ?? [];
                return (
                  <div key={c.date} className={`min-h-28 bg-card p-1.5 ${c.inMonth ? '' : 'opacity-50'}`}>
                    <Link href={href('day', c.date)} className={`mb-1 inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs hover:bg-champagne ${c.date === today ? 'bg-ink text-ink-fg hover:bg-ink' : ''}`} aria-label={`${c.date}, ${items.length} bookings`}>{Number(c.date.slice(8))}</Link>
                    <ul className="space-y-1">{items.slice(0, 2).map((a) => <Chip key={a.id} a={a} />)}</ul>
                    {items.length > 2 && <Link href={href('day', c.date)} className="mt-1 block text-xs text-brand hover:underline">+{items.length - 2} more</Link>}
                  </div>
                );
              })}
            </div>
          </div>
          <ul className="space-y-2 md:hidden">
            {monthGrid(monthOf(date)).filter((c) => c.inMonth && byDay.has(c.date)).map((c) => (
              <li key={c.date}><Link href={href('day', c.date)} className="card flex items-center justify-between !py-3"><span>{new Date(`${c.date}T12:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })}</span><span className="badge bg-champagne text-brand">{byDay.get(c.date)!.length} booking{byDay.get(c.date)!.length === 1 ? '' : 's'}</span></Link></li>
            ))}
            {!total && <li><EmptyState title="Nothing booked this month" /></li>}
          </ul>
        </>
      )}

      {!errorMessage && view === 'week' && (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays(date).map((d, i) => {
            const items = byDay.get(d) ?? [];
            return (
              <section key={d} aria-label={d} className={`rounded-2xl border bg-card p-3 ${d === today ? 'border-gold' : 'border-line'}`}>
                <Link href={href('day', d)} className="mb-2 block text-xs uppercase tracking-wider text-muted hover:text-fg">{DOW_SHORT[i]} <span className={`ml-1 text-sm ${d === today ? 'font-semibold text-brand' : 'text-fg'}`}>{Number(d.slice(8))}</span></Link>
                {items.length ? <ul className="space-y-1.5">{items.map((a) => <Chip key={a.id} a={a} />)}</ul> : <p className="text-xs text-muted">Free</p>}
              </section>
            );
          })}
        </div>
      )}

      {!errorMessage && view === 'day' && (
        (byDay.get(date) ?? []).length === 0 ? <EmptyState title="No bookings on this day" text="Use the arrows to look at another day." /> : (
          <ul className="space-y-3">
            {(byDay.get(date) ?? []).map((a) => (
              <li key={a.id} className="card flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-4"><p className="w-14 font-display text-2xl font-semibold">{fmtTime(a.starts_at)}</p>
                  <div><p className="font-medium">{a.salon_services?.name}</p><p className="text-sm text-muted">{who(a)}</p><p className="text-xs text-muted">Expected duration: {a.salon_services?.duration_min ?? 0} min · Ends {fmtTime(a.ends_at)}</p></div></div>
                <div className="flex flex-col items-end gap-2"><StatusBadge status={a.status} />{s.role !== 'receptionist' && <StatusActions id={a.id} status={a.status} startsAt={a.starts_at} />}</div>
              </li>
            ))}
          </ul>
        )
      )}
      <p className="mt-4 text-xs text-muted">{total} booking{total === 1 ? '' : 's'} in this view{total >= 1500 ? ' (showing the first 1,500)' : ''}.</p>
    </>
  );
}
