import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { initials, kes } from '@/lib/salon/format';

export const dynamic = 'force-dynamic';
const PAGE = 20;

export default async function Customers({ searchParams, params }: { searchParams: Promise<{ q?: string; page?: string }>; params: Promise<{ role: string }> }) {
  const session = await requireRole(['manager', 'admin']);
  const { role } = await params;
  const sp = await searchParams;
  const term = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 60);   // keep the filter syntax safe
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();

  const { data: salonCustomers, error: customersError } = await db.from('salon_customers')
    .select('customer_id').eq('salon_id', session.salonId).eq('active', true);
  if (customersError) return <p role="alert" className="card text-sm text-danger">Could not load this salon's customers.</p>;
  let customerIds = [...new Set((salonCustomers ?? []).map((row: any) => row.customer_id))];
  if (session.role === 'manager') {
    const { data: visibleAppointments, error: appointmentsError } = await db.from('appointments')
      .select('customer_id').eq('salon_id', session.salonId).in('branch_id', session.branchIds);
    if (appointmentsError) return <p role="alert" className="card text-sm text-danger">Could not determine customers in your assigned branches.</p>;
    const visibleIds = new Set((visibleAppointments ?? []).map((row: any) => row.customer_id));
    customerIds = customerIds.filter((id) => visibleIds.has(id));
  }
  let q = db.from('profiles').select('id,full_name,email,phone,created_at', { count: 'exact' })
    .eq('role', 'customer').is('deleted_at', null);
  q = customerIds.length ? q.in('id', customerIds) : q.in('id', ['00000000-0000-0000-0000-000000000000']);
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data, count, error: profileError } = await q.order('created_at', { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (profileError) return <p role="alert" className="card text-sm text-danger">Could not load customer profiles.</p>;
  const ids = (data ?? []).map((c: any) => c.id);
  const { data: appts, error: statsError } = ids.length
    ? await db.from('appointments').select('customer_id,status,price,starts_at')
        .eq('salon_id', session.salonId).in('branch_id', session.branchIds).in('customer_id', ids)
    : { data: [] as any[], error: null };
  if (statsError) return <p role="alert" className="card text-sm text-danger">Could not load customer visit history.</p>;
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
      <PageHeader title="Customers" description="Everyone who has an account. Open a customer to see their full history." />
      <form method="get" className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="q">Search customers</label><input id="q" name="q" defaultValue={term} placeholder="Search name, email or phone" className="field max-w-sm" />
        <button className="btn">Search</button>
        {term && <Link href={`/app/${role}/customers`} className="btn-ghost">Clear</Link>}
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} customer{count === 1 ? '' : 's'}</p>
      {!data?.length ? <div className="mt-4"><EmptyState title="No customers found" text={term ? 'Try a different name, email or phone number.' : 'Customers appear here when they sign up.'} /></div> : (
        <div className="card mt-4 overflow-x-auto !p-0">
          <table className="table-clean">
            <thead><tr><th>Customer</th><th>Phone</th><th>Visits</th><th>Spent</th><th>Last visit</th></tr></thead>
            <tbody>
              {data.map((c: any) => {
                const s = stats.get(c.id);
                return (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/app/${role}/customers/${c.id}`} className="flex items-center gap-3 hover:text-brand">
                        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-champagne text-xs font-semibold text-brand">{initials(c.full_name ?? c.email ?? '?')}</span>
                        <span><span className="block font-medium">{c.full_name ?? 'No name'}</span><span className="block text-xs text-muted">{c.email}</span></span>
                      </Link>
                    </td>
                    <td>{c.phone ? `+${c.phone}` : '—'}</td>
                    <td>{s?.visits ?? 0}</td>
                    <td>{kes(s?.spend ?? 0)}</td>
                    <td>{s?.last ? fmtDateTime(s.last) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={pages} href={link} />
    </>
  );
}
