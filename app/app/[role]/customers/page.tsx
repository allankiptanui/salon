import Link from 'next/link';
import { notFound } from 'next/navigation';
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
  const s = await requireRole(['receptionist', 'manager', 'admin']);
  const { role } = await params;
  if (role !== s.role) notFound();
  const isReceptionist = s.role === 'receptionist';
  const sp = await searchParams;
  const term = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 60).toLowerCase();
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();

  const { data: associations, error: associationError } = await db.from('salon_customers')
    .select('customer_id').eq('salon_id', s.salonId).eq('active', true);
  if (associationError) throw new Error('customer_list_unavailable');
  let ids = (associations ?? []).map((x: any) => x.customer_id);
  if (s.role === 'manager' || s.role === 'receptionist') {
    const { data: branchAppointments, error: branchError } = await db.from('appointments')
      .select('customer_id').eq('salon_id',s.salonId).in('branch_id',s.branchIds);
    if (branchError) throw new Error('customer_branch_scope_unavailable');
    const visible = new Set((branchAppointments ?? []).map((a:any)=>a.customer_id));
    ids = ids.filter((id:string)=>visible.has(id));
  }
  const profileResult = ids.length
    ? isReceptionist
      ? await db.from('profiles').select('id,full_name,phone,created_at').in('id', ids).is('deleted_at', null).order('created_at', { ascending: false })
      : await db.from('profiles').select('id,full_name,email,phone,created_at').in('id', ids).is('deleted_at', null).order('created_at', { ascending: false })
    : { data: [] as any[], error: null };
  if (profileResult.error) throw new Error('customer_profiles_unavailable');
  const profiles = (profileResult.data ?? []) as any[];
  const filtered = profiles.filter((p: any) =>
    !term || [p.full_name, p.phone, ...(isReceptionist ? [] : [p.email])].some((v) => String(v ?? '').toLowerCase().includes(term))
  );
  const count = filtered.length;
  const data = filtered.slice((page - 1) * PAGE, page * PAGE);
  const visibleIds = data.map((x: any) => x.id);
  const appointmentResult = visibleIds.length
    ? isReceptionist
      ? await db.from('appointments').select('customer_id,status,starts_at').eq('salon_id', s.salonId).in('customer_id', visibleIds).in('branch_id', s.branchIds)
      : await db.from('appointments').select('customer_id,status,price,starts_at').eq('salon_id', s.salonId).in('customer_id', visibleIds).in('branch_id', s.branchIds)
    : { data: [] as any[] };
  const appts = (appointmentResult.data ?? []) as any[];
  const stats = new Map<string, { visits: number; spend: number; last: string | null }>();
  for (const a of appts) {
    const stat = stats.get(a.customer_id) ?? { visits: 0, spend: 0, last: null };
    if (a.status === 'completed') { stat.visits++; stat.spend += a.price ?? 0; if (!stat.last || a.starts_at > stat.last) stat.last = a.starts_at; }
    stats.set(a.customer_id, stat);
  }
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/app/${role}/customers?${new URLSearchParams({ ...(term ? { q: term } : {}), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Customers" description={isReceptionist ? 'Find customers by name or phone within your assigned branches. Contact details are limited to reception needs.' : 'Everyone who has an account. Open a customer to see their full history.'} />
      <form method="get" className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="q">Search customers</label><input id="q" name="q" defaultValue={term} placeholder={isReceptionist ? "Search name or phone" : "Search name, email or phone"} className="field max-w-sm" />
        <button className="btn">Search</button>
        {term && <Link href={`/app/${role}/customers`} className="btn-ghost">Clear</Link>}
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} customer{count === 1 ? '' : 's'}</p>
      {!data?.length ? <div className="mt-4"><EmptyState title="No customers found" text={term ? 'Try a different name, email or phone number.' : 'Customers appear here when they sign up.'} /></div> : (
        <div className="card mt-4 overflow-x-auto !p-0">
          <table className="table-clean">
            <thead><tr><th>Customer</th><th>Phone</th><th>Visits</th>{!isReceptionist && <th>Spent</th>}<th>Last visit</th></tr></thead>
            <tbody>
              {data.map((c: any) => {
                const s = stats.get(c.id);
                return (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/app/${role}/customers/${c.id}`} className="flex items-center gap-3 hover:text-brand">
                        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-champagne text-xs font-semibold text-brand">{initials(c.full_name ?? c.email ?? '?')}</span>
                        <span><span className="block font-medium">{c.full_name ?? 'No name'}</span>{!isReceptionist && <span className="block text-xs text-muted">{c.email}</span>}</span>
                      </Link>
                    </td>
                    <td>{c.phone ? `+${c.phone}` : '—'}</td>
                    <td>{s?.visits ?? 0}</td>
                    {!isReceptionist && <td>{kes(s?.spend ?? 0)}</td>}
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
