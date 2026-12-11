import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';
const PAGE = 15;

export default async function History({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const s = await requireRole(['staff']);
  const page = Math.max(1, Math.min(1000, Number((await searchParams).page) || 1));
  const db = admin();
  const [{ data, count }, { data: log }] = await Promise.all([
    db.from('appointments')
      .select('id,starts_at,status,price,salon_services!appointments_service_id_fkey(name),profiles!customer_id(full_name)', { count: 'exact' })
      .eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId).in('status', ['completed', 'no_show', 'cancelled'])
      .order('starts_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    db.from('audit_logs').select('id,action,created_at').eq('salon_id', s.salonId).eq('actor_id', s.userId).order('created_at', { ascending: false }).limit(10)
  ]);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));

  return (
    <>
      <PageHeader title="History" />
      {!data?.length ? <p className="card mt-6 text-sm text-muted">No finished appointments yet.</p> : (
        <ul className="mt-6 space-y-2">
          {data.map((a: any) => (
            <li key={a.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div><p className="font-medium">{a.salon_services?.name} · {a.profiles?.full_name ?? 'Customer'}</p><p className="text-sm text-muted">{fmtDateTime(a.starts_at)}</p></div>
              <div className="text-right text-sm"><p>KES {a.price.toLocaleString()}</p><p className="text-muted">{a.status.replace('_', ' ')}</p></div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-ghost" href={`/app/staff/history?page=${page - 1}`}>Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-ghost" href={`/app/staff/history?page=${page + 1}`}>Next</Link> : <span />}
        </div>
      )}

      <h2 className="label mt-10">My recent activity</h2>
      {!log?.length ? <p className="text-sm text-muted">No activity yet.</p> : (
        <ul className="space-y-1 text-sm">
          {log.map((l: any) => (
            <li key={l.id} className="flex justify-between gap-3 border-b border-fg/10 py-2">
              <span>{l.action.replace('appointment.', 'Marked ').replace('_', ' ')}</span><span className="text-muted">{fmtDateTime(l.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
