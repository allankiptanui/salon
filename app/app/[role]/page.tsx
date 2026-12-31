import Link from 'next/link';
import { getSession } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { can } from '@/lib/permissions';
import { fmtDateTime, nairobiToday } from '@/lib/salon/dates';
import { BarChart } from '@/components/bar-chart';
import { change, derive, type Metrics } from '@/lib/salon/metrics';
import { dayRange, monthStart } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { TodayBoard } from '@/components/dashboard/today-board';
import { kes } from '@/lib/salon/format';

const greeting = () => { const h = (new Date().getUTCHours() + 3) % 24; return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export const dynamic = 'force-dynamic';

export default async function RoleHome() {
  const s = (await getSession())!;
  const db = admin();

  if (s.role === 'customer') {
    const nowIso = new Date().toISOString();
    const { data: next } = await db.from('appointments')
      .select('id,starts_at,status,price,salon_services(name),staff_profiles(profiles(full_name))')
      .eq('salon_id', s.salonId).eq('customer_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso)
      .order('starts_at').limit(1);
    const a: any = next?.[0];
    return (
      <>
        <PageHeader title={`${greeting()}${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Your appointments and bookings in one place."
          actions={<Link href="/app/customer/book" className="btn">Book an appointment</Link>} />
        <h2 className="label">Your next appointment</h2>
        {a ? (
          <div className="card flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-display text-2xl font-semibold">{a.salon_services?.name}</p>
              <p className="mt-1 text-sm text-muted">{fmtDateTime(a.starts_at)} · with {a.staff_profiles?.profiles?.full_name ?? 'your stylist'}</p>
              <div className="mt-2"><StatusBadge status={a.status} /></div>
            </div>
            <Link href="/app/customer/appointments" className="btn-ghost">Manage</Link>
          </div>
        ) : <EmptyState title="Nothing booked yet" text="Pick a service, a stylist and a time. It takes about a minute." action={<Link href="/app/customer/book" className="btn">Book now</Link>} />}
      </>
    );
  }

  if (s.role === 'manager' || s.role === 'admin') {
    const { data: raw, error } = await db.rpc('dashboard_metrics_for_salon', { p_actor: s.userId, p_salon: s.salonId });
    if (error || !raw) return <p role="alert" className="card text-sm text-danger">Dashboard metrics are temporarily unavailable. Refresh and try again, or contact your administrator if the problem persists.</p>;
    const m = raw as Metrics;
    const d = derive(m);
    const rev = change(m.month.revenue, m.prev_month.revenue);
    const kpis: [string, string, string?][] = [
      ['Revenue this month', kes(m.month.revenue), `${rev.text} vs last month (${m.prev_month.revenue.toLocaleString()})`],
      ['Completed', String(m.month.completed), `${m.prev_month.completed} last month`],
      ['Bookings made', String(m.month.bookings), `${m.month.cancelled} cancelled`],
      ['Today', String(m.today), 'active appointments'],
      ['Awaiting confirmation', String(m.pending), 'future, pending'],
      ['Avg ticket', kes(d.avgTicket)],
      ['No-show rate', `${d.noShowRate}%`, `${m.month.no_shows} this month`],
      ['Customers', String(m.customers.total), `${m.customers.new_month} new this month`],
      ['Active (90 days)', String(m.customers.active_90d)],
      ['Retention', `${d.retention}%`, `${m.customers.repeat} of ${m.customers.with_completed} came back`]
    ];
    const short = (day: string) => day.slice(8);
    return (
      <>
        <PageHeader title={`${greeting()}${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Live from your bookings. Month figures use Nairobi time."
          actions={<Link href={`/app/${s.role}/calendar`} className="btn-ghost">Open calendar</Link>} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {kpis.map(([label, value, sub]) => <StatCard key={label} label={label} value={value} hint={sub} />)}
        </div>
        <TodayBoard salonId={s.salonId!} role={s.role} />
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <BarChart title="Bookings per day (last 14 days)" data={m.daily.map((x) => ({ label: short(x.day), value: x.bookings }))} />
          <BarChart title="Revenue per day (completed, KES)" data={m.daily.map((x) => ({ label: short(x.day), value: x.revenue }))} format={(n) => `KES ${n.toLocaleString()}`} />
        </div>
        <h2 className="label mt-10">Team this month</h2>
        {!m.staff.length ? <EmptyState title="No stylists yet" text="An admin adds stylists from Users, then you set their services and hours in Team." /> : (
          <div className="card overflow-x-auto !p-0">
            <table className="table-clean">
              <thead><tr><th>Stylist</th><th>Completed</th><th>Revenue</th><th>No-shows</th></tr></thead>
              <tbody>
                {m.staff.map((x) => (
                  <tr key={x.id}><td>{x.name ?? 'Stylist'}{!x.active && <span className="ml-2 text-xs text-muted">(inactive)</span>}</td>
                    <td>{x.completed}</td><td>{kes(x.revenue)}</td><td>{x.no_shows}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }

  if (s.role === 'staff') {
    const today = nairobiToday();
    const [d0, d1] = dayRange(today);
    const nowIso = new Date().toISOString();
    const [{ count: todayCount }, { count: toConfirm }, { data: monthDone }, { data: nextRows }] = await Promise.all([
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('salon_id', s.salonId).eq('staff_id', s.userId).in('branch_id', s.branchIds).in('status', ['pending', 'confirmed']).gte('starts_at', d0).lt('starts_at', d1),
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('salon_id', s.salonId).eq('staff_id', s.userId).in('branch_id', s.branchIds).eq('status', 'pending').gte('starts_at', nowIso),
      db.from('appointments').select('price').eq('salon_id', s.salonId).eq('staff_id', s.userId).in('branch_id', s.branchIds).eq('status', 'completed').gte('starts_at', monthStart(today)).limit(1000),
      db.from('appointments').select('id,starts_at,status,salon_services(name),profiles!customer_id(full_name)')
        .eq('salon_id', s.salonId).eq('staff_id', s.userId).in('branch_id', s.branchIds).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso).order('starts_at').limit(1)
    ]);
    const done = monthDone ?? [];
    const earned = done.reduce((t: number, r: any) => t + r.price, 0);
    const n: any = nextRows?.[0];
    const stats: [string, string | number][] = [
      ['Today', todayCount ?? 0], ['Awaiting confirmation', toConfirm ?? 0],
      ['Completed this month', done.length], ['Service value this month', kes(earned)]
    ];
    return (
      <>
        <PageHeader title={`${greeting()}${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Your day at a glance." actions={<Link href="/app/staff/calendar" className="btn-ghost">Open calendar</Link>} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(([label, value]) => <StatCard key={label} label={label} value={value} />)}
        </div>
        <h2 className="label mt-10">Next up</h2>
        {n ? (
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-display text-2xl font-semibold">{n.salon_services?.name} · {n.profiles?.full_name ?? 'Customer'}</p><p className="mt-1 text-sm text-muted">{fmtDateTime(n.starts_at)}</p><div className="mt-2"><StatusBadge status={n.status} /></div></div>
            <Link href="/app/staff/schedule" className="btn-ghost">Open schedule</Link>
          </div>
        ) : <EmptyState title="Nothing coming up" text="New bookings appear here as soon as customers make them." />}
      </>
    );
  }

  let q = db.from('appointments').select('id,starts_at,status,price,salon_services(name)').eq('salon_id', s.salonId).in('branch_id', s.branchIds).order('starts_at', { ascending: false }).limit(20);
  if (!can(s.role, 'appointment:read_all')) q = q.eq('salon_id', s.salonId).eq('staff_id', s.userId).in('branch_id', s.branchIds);
  const { data } = await q;
  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome{s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}.</h1>
      <h2 className="label mt-8">Appointments</h2>
      {!data?.length ? <p className="card text-sm text-muted">No appointments yet.</p> : (
        <ul className="space-y-2">
          {data.map((a: any) => (
            <li key={a.id} className="card flex items-center justify-between gap-3">
              <div><p className="font-medium">{a.salon_services?.name}</p><p className="text-sm text-muted">{fmtDateTime(a.starts_at)}</p></div>
              <div className="text-right text-sm"><p>KES {a.price.toLocaleString()}</p><p className="text-muted">{a.status}</p></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
