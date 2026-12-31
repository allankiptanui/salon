import Link from 'next/link';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime, nairobiToday } from '@/lib/salon/dates';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';

const DUE_AFTER_DAYS = 21;

export async function TodayBoard({ salonId, role }: { salonId: string; role: string }) {
  const db = admin();
  const dayStart = new Date(`${nairobiToday()}T00:00:00+03:00`);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const base = () => db.from('appointments').select('id,customer_id,starts_at,status,salon_services(name)').eq('salon_id', salonId);
  const [today, past, future] = await Promise.all([
    base().gte('starts_at', dayStart.toISOString()).lt('starts_at', dayEnd.toISOString()).order('starts_at').limit(20),
    base().eq('status', 'completed').order('starts_at', { ascending: false }).limit(500),
    db.from('appointments').select('customer_id').eq('salon_id', salonId).in('status', ['pending', 'confirmed']).gte('starts_at', new Date().toISOString())
  ]);
  if (today.error || past.error || future.error) return <p role="alert" className="card mt-6 text-sm text-danger">Today’s schedule could not be loaded. Refresh to try again.</p>;

  // Latest completed visit per customer, keeping those with nothing booked ahead.
  const booked = new Set((future.data ?? []).map((a: any) => a.customer_id));
  const last = new Map<string, any>();
  for (const a of (past.data ?? []) as any[]) if (a.customer_id && !last.has(a.customer_id)) last.set(a.customer_id, a);
  const cutoff = Date.now() - DUE_AFTER_DAYS * 86_400_000;
  const due = [...last.values()].filter(a => !booked.has(a.customer_id) && new Date(a.starts_at).getTime() <= cutoff).slice(0, 6);

  const ids = [...new Set([...(today.data ?? []), ...due].map((a: any) => a.customer_id).filter(Boolean))];
  const { data: people } = ids.length ? await db.from('profiles').select('id,full_name').in('id', ids) : { data: [] };
  const name = (id: string) => (people as any[] | null)?.find(p => p.id === id)?.full_name ?? 'Walk-in customer';

  const row = (a: any, detail: string, end: React.ReactNode) => (
    <li key={a.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-champagne font-semibold">{name(a.customer_id)[0]}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{name(a.customer_id)}</p>
        <p className="truncate text-sm text-muted">{detail}</p>
      </div>
      {end}
    </li>
  );

  return (
    <div className="mt-6 grid animate-rise gap-4 md:grid-cols-2">
      <section className="card">
        <h2 className="font-display text-xl font-semibold">Today’s chairs</h2>
        {today.data?.length
          ? <ul className="mt-2">{(today.data as any[]).map(a => row(a, `${fmtDateTime(a.starts_at)} · ${a.salon_services?.name ?? 'Service'}`, <StatusBadge status={a.status} />))}</ul>
          : <EmptyState title="No bookings today" text="Add a walk-in or check the calendar." action={<Link href={`/app/${role}/calendar`} className="btn-ghost">Open calendar</Link>} />}
      </section>
      <section className="card">
        <h2 className="font-display text-xl font-semibold">Due to return</h2>
        <p className="text-sm text-muted">Last visit {DUE_AFTER_DAYS}+ days ago, nothing booked.</p>
        {due.length
          ? <ul className="mt-2">{due.map(a => row(a, `${a.salon_services?.name ?? 'Service'} · ${fmtDateTime(a.starts_at)}`, <Link href={`/app/${role}/customers/${a.customer_id}`} className="btn-ghost min-h-11">View</Link>))}</ul>
          : <EmptyState title="Nobody is due" text="Customers appear here when it is time to invite them back." />}
      </section>
    </div>
  );
}
