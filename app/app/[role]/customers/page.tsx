import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime } from '@/lib/salon/dates';

export const dynamic = 'force-dynamic';
const PAGE = 20;

export default async function Customers({ searchParams, params }: { searchParams: Promise<{ q?: string; page?: string }>; params: Promise<{ role: string }> }) {
  await requireRole(['manager', 'admin']);
  const { role } = await params;
  const sp = await searchParams;
  const term = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 60);   // keep the filter syntax safe
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();

  let q = db.from('profiles').select('id,full_name,email,phone,created_at', { count: 'exact' }).eq('role', 'customer').is('deleted_at', null);
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data, count } = await q.order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);

  // visit stats for just this page of customers (at most 20 ids)
  const ids = (data ?? []).map((c: any) => c.id);
  const { data: appts } = ids.length
    ? await db.from('appointments').select('customer_id,status,price,starts_at').in('customer_id', ids)
    : { data: [] as any[] };
  const stats = new Map<string, { visits: number; spend: number; last: string | null }>();
  for (const a of (appts ?? []) as any[]) {
    const s = stats.get(a.customer_id) ?? { visits: 0, spend: 0, last: null };
    if (a.status === 'completed') { s.visits++; s.spend += a.price; if (!s.last || a.starts_at > s.last) s.last = a.starts_at; }
    stats.set(a.customer_id, s);
  }
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/app/${role}/customers?${new URLSearchParams({ ...(term ? { q: term } : {}), page: String(p) })}`;

  return (
    <>
      <h1 className="text-2xl font-semibold">Customers</h1>
      <form method="get" className="mt-6 flex gap-2">
        <input name="q" defaultValue={term} placeholder="Search name, email or phone" className="field max-w-sm" />
        <button className="btn">Search</button>
        {term && <Link href={`/app/${role}/customers`} className="btn-ghost">Clear</Link>}
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} customer{count === 1 ? '' : 's'}</p>
      {!data?.length ? <p className="card mt-4 text-sm text-muted">No customers found.</p> : (
        <div className="card mt-4 overflow-x-auto !p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-fg/10 text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Visits</th><th className="px-4 py-3">Spent</th><th className="px-4 py-3">Last visit</th></tr></thead>
            <tbody className="divide-y divide-fg/10">
              {data.map((c: any) => {
                const s = stats.get(c.id);
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-3">{c.full_name ?? '—'}<br /><span className="text-xs text-muted">{c.email}</span></td>
                    <td className="px-4 py-3">{c.phone ? `+${c.phone}` : '—'}</td>
                    <td className="px-4 py-3">{s?.visits ?? 0}</td>
                    <td className="px-4 py-3">KES {(s?.spend ?? 0).toLocaleString()}</td>
                    <td className="px-4 py-3">{s?.last ? fmtDateTime(s.last) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
