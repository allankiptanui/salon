import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime, addDays, nairobiToday } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';
const PAGE = 30;
const GROUPS = ['booking', 'appointment', 'service', 'staff', 'user', 'settings', 'broadcast', 'export', 'report', 'profile'];

export default async function Audit({ searchParams, params }: { searchParams: Promise<{ group?: string; page?: string }>; params: Promise<{ role: string }> }) {
  const session = await requireRole(['admin']);
  const { role: area } = await params;
  const sp = await searchParams;
  const group = GROUPS.includes(sp.group ?? '') ? sp.group! : '';
  const page = Math.max(1, Math.min(2000, Number(sp.page) || 1));
  const db = admin();

  let q = db.from('audit_logs').select('id,created_at,actor_id,action,entity,entity_id,meta', { count: 'exact' }).eq('salon_id', session.salonId);
  if (group) q = q.like('action', `${group}.%`);
  const { data, count } = await q.order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const ids = [...new Set((data ?? []).map((r: any) => r.actor_id).filter(Boolean))];
  const { data: people } = ids.length ? await db.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] as any[] };
  const who = new Map((people ?? []).map((p: any) => [p.id, p.full_name || p.email]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/app/${area}/audit?${new URLSearchParams({ ...(group ? { group } : {}), page: String(p) })}`;
  const today = nairobiToday();

  return (
    <>
      <PageHeader title="Audit log" description="Who did what, and when. Entries cannot be edited or deleted from this app." />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <form method="get" className="flex gap-2">
          <select name="group" defaultValue={group} className="field !w-auto"><option value="">All activity</option>{GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}</select>
          <button className="btn">Filter</button>
        </form>
        <form method="get" action="/api/v1/admin/export/audit" className="flex flex-wrap items-end gap-2">
          <input type="date" name="from" aria-label="From" className="field !w-auto" defaultValue={addDays(today, -30)} required />
          <input type="date" name="to" aria-label="To" className="field !w-auto" defaultValue={today} required />
          <button className="btn-ghost">Export CSV</button>
        </form>
      </div>
      <p className="mt-3 text-sm text-muted">{count ?? 0} entries</p>
      {!data?.length ? <p className="card mt-4 text-sm text-muted">Nothing logged yet.</p> : (
        <div className="card mt-4 overflow-x-auto !p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-fg/10 text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Details</th></tr></thead>
            <tbody className="divide-y divide-fg/10">
              {data.map((r: any) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-3">{fmtDateTime(r.created_at)}</td>
                  <td className="px-4 py-3">{who.get(r.actor_id) ?? (r.actor_id ? 'unknown user' : 'system')}</td>
                  <td className="px-4 py-3 font-mono text-xs">{r.action}</td>
                  <td className="px-4 py-3 text-xs text-muted">{r.entity}{r.entity_id ? ` ${String(r.entity_id).slice(0, 8)}` : ''}{r.meta && Object.keys(r.meta).length ? ` · ${JSON.stringify(r.meta).slice(0, 120)}` : ''}</td>
                </tr>
              ))}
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
