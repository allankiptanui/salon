import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { CancelButton } from '@/components/cancel-button';
import { canCancel, fmtDateTime } from '@/lib/salon/dates';

export const dynamic = 'force-dynamic';
const PAGE = 10;
const badge: Record<string, string> = {
  pending: 'bg-brand/15 text-brand', confirmed: 'bg-ok/15 text-ok', completed: 'bg-fg/10 text-muted',
  cancelled: 'bg-danger/10 text-danger', no_show: 'bg-danger/10 text-danger'
};

export default async function Appointments({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; booked?: string }> }) {
  const s = await requireRole(['customer']);
  const sp = await searchParams;
  const tab = sp.tab === 'past' ? 'past' : 'upcoming';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const nowIso = new Date().toISOString();

  let q = admin().from('appointments')
    .select('id,starts_at,status,price,salon_services(name),staff_profiles(profiles(full_name))', { count: 'exact' })
    .eq('customer_id', s.userId);
  q = tab === 'upcoming'
    ? q.in('status', ['pending', 'confirmed']).gte('starts_at', nowIso).order('starts_at', { ascending: true })
    : q.or(`starts_at.lt.${nowIso},status.in.(completed,cancelled,no_show)`).order('starts_at', { ascending: false });
  const { data, count } = await q.range((page - 1) * PAGE, page * PAGE - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My appointments</h1>
        <Link href="/app/customer/book" className="btn">Book new</Link>
      </div>
      {sp.booked && <p role="status" className="mt-4 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">Booked! You'll get a notification when it's confirmed.</p>}

      <div className="mt-6 inline-flex rounded-full border border-fg/15 p-1 text-sm">
        {(['upcoming', 'past'] as const).map((t) => (
          <Link key={t} href={`/app/customer/appointments?tab=${t}`}
            className={`rounded-full px-4 py-1.5 capitalize ${tab === t ? 'bg-brand text-brand-fg' : 'text-muted'}`}>{t}</Link>
        ))}
      </div>

      {!data?.length ? (
        <p className="card mt-4 text-sm text-muted">{tab === 'upcoming' ? 'No upcoming appointments.' : 'No past appointments yet.'}</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {data.map((a: any) => (
            <li key={a.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{a.salon_services?.name}</p>
                <p className="text-sm text-muted">{fmtDateTime(a.starts_at)} · {a.staff_profiles?.profiles?.full_name ?? 'Stylist'}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm">KES {a.price.toLocaleString()}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${badge[a.status] ?? ''}`}>{a.status.replace('_', ' ')}</span>
                {canCancel(a.status, a.starts_at) && <CancelButton id={a.id} />}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-ghost" href={`/app/customer/appointments?tab=${tab}&page=${page - 1}`}>Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-ghost" href={`/app/customer/appointments?tab=${tab}&page=${page + 1}`}>Next</Link> : <span />}
        </div>
      )}
    </>
  );
}
