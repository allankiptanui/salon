import Link from 'next/link';
import { getSession } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { can } from '@/lib/permissions';
import { fmtDateTime, nairobiToday } from '@/lib/salon/dates';
import { BarChart } from '@/components/bar-chart';
import { change, derive, type Metrics } from '@/lib/salon/metrics';
import { dayRange, monthStart } from '@/lib/salon/staff';

export const dynamic = 'force-dynamic';

export default async function RoleHome() {
  const s = (await getSession())!;
  const db = admin();

  if (s.role === 'customer') {
    const nowIso = new Date().toISOString();
    const { data: next } = await db.from('appointments')
      .select('id,starts_at,status,price,salon_services(name),staff_profiles(profiles(full_name))')
      .eq('customer_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso)
      .order('starts_at').limit(1);
    const a: any = next?.[0];
    return (
      <>
        <h1 className="text-2xl font-semibold">Welcome{s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}.</h1>
        <h2 className="label mt-8">Your next appointment</h2>
        {a ? (
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">{a.salon_services?.name}</p>
              <p className="text-sm text-muted">{fmtDateTime(a.starts_at)} · with {a.staff_profiles?.profiles?.full_name ?? 'your stylist'}</p>
            </div>
            <Link href="/app/customer/appointments" className="btn-ghost">Manage</Link>
          </div>
        ) : (
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Nothing booked yet.</p>
            <Link href="/app/customer/book" className="btn">Book now</Link>
          </div>
        )}
      </>
    );
  }

  if (s.role === 'manager' || s.role === 'admin') {
    const { data: raw, error } = await db.rpc('dashboard_metrics');
    if (error || !raw) return <p role="alert" className="card text-sm text-danger">Could not load the dashboard. Run migration 0005_manager.sql in Supabase.</p>;
    const m = raw as Metrics;
    const d = derive(m);
    const rev = change(m.month.revenue, m.prev_month.revenue);
    const kpis: [string, string, string?][] = [
      ['Revenue this month', `KES ${m.month.revenue.toLocaleString()}`, `${rev.text} vs last month (${m.prev_month.revenue.toLocaleString()})`],
      ['Completed', String(m.month.completed), `${m.prev_month.completed} last month`],
      ['Bookings made', String(m.month.bookings), `${m.month.cancelled} cancelled`],
      ['Today', String(m.today), 'active appointments'],
      ['Awaiting confirmation', String(m.pending), 'future, pending'],
      ['Avg ticket', `KES ${d.avgTicket.toLocaleString()}`],
      ['No-show rate', `${d.noShowRate}%`, `${m.month.no_shows} this month`],
      ['Customers', String(m.customers.total), `${m.customers.new_month} new this month`],
      ['Active (90 days)', String(m.customers.active_90d)],
      ['Retention', `${d.retention}%`, `${m.customers.repeat} of ${m.customers.with_completed} came back`]
    ];
    const short = (day: string) => day.slice(8);
    return (
      <>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="mt-1 text-sm text-muted">Live from your bookings. Month figures use Nairobi time.</p>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {kpis.map(([label, value, sub]) => (
            <div key={label} className="card"><p className="label !mb-1">{label}</p><p className="text-xl font-semibold">{value}</p>{sub && <p className="mt-1 text-xs text-muted">{sub}</p>}</div>
          ))}
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <BarChart title="Bookings per day (last 14 days)" data={m.daily.map((x) => ({ label: short(x.day), value: x.bookings }))} />
          <BarChart title="Revenue per day (completed, KES)" data={m.daily.map((x) => ({ label: short(x.day), value: x.revenue }))} format={(n) => `KES ${n.toLocaleString()}`} />
        </div>
        <h2 className="label mt-8">Team this month</h2>
        {!m.staff.length ? <p className="card text-sm text-muted">No stylists yet.</p> : (
          <div className="card overflow-x-auto !p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-fg/10 text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">Stylist</th><th className="px-4 py-3">Completed</th><th className="px-4 py-3">Revenue</th><th className="px-4 py-3">No-shows</th></tr></thead>
              <tbody className="divide-y divide-fg/10">
                {m.staff.map((x) => (
                  <tr key={x.id}><td className="px-4 py-3">{x.name ?? 'Stylist'}{!x.active && <span className="ml-2 text-xs text-muted">(inactive)</span>}</td>
                    <td className="px-4 py-3">{x.completed}</td><td className="px-4 py-3">KES {x.revenue.toLocaleString()}</td><td className="px-4 py-3">{x.no_shows}</td></tr>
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
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('staff_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', d0).lt('starts_at', d1),
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('staff_id', s.userId).eq('status', 'pending').gte('starts_at', nowIso),
      db.from('appointments').select('price').eq('staff_id', s.userId).eq('status', 'completed').gte('starts_at', monthStart(today)).limit(1000),
      db.from('appointments').select('id,starts_at,status,salon_services(name),profiles!customer_id(full_name)')
        .eq('staff_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso).order('starts_at').limit(1)
    ]);
    const done = monthDone ?? [];
    const earned = done.reduce((t: number, r: any) => t + r.price, 0);
    const n: any = nextRows?.[0];
    const stats: [string, string | number][] = [
      ['Today', todayCount ?? 0], ['Awaiting confirmation', toConfirm ?? 0],
      ['Completed this month', done.length], ['Service value this month', `KES ${earned.toLocaleString()}`]
    ];
    return (
      <>
        <h1 className="text-2xl font-semibold">Welcome{s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}.</h1>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="card"><p className="label !mb-1">{label}</p><p className="text-2xl font-semibold">{value}</p></div>
          ))}
        </div>
        <h2 className="label mt-8">Next up</h2>
        {n ? (
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-medium">{n.salon_services?.name} · {n.profiles?.full_name ?? 'Customer'}</p><p className="text-sm text-muted">{fmtDateTime(n.starts_at)} · {n.status}</p></div>
            <Link href="/app/staff/schedule" className="btn-ghost">Open schedule</Link>
          </div>
        ) : <p className="card text-sm text-muted">Nothing coming up.</p>}
      </>
    );
  }

  let q = db.from('appointments').select('id,starts_at,status,price,salon_services(name)').order('starts_at', { ascending: false }).limit(20);
  if (!can(s.role, 'appointment:read_all')) q = q.eq('staff_id', s.userId);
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
