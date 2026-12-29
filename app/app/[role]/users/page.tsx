import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { UserActions } from '@/components/user-actions';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';
const PAGE = 20;
const ROLES = ['customer', 'staff', 'manager', 'admin'];

export default async function Users({ searchParams, params }: { searchParams: Promise<{ q?: string; role?: string; page?: string }>; params: Promise<{ role: string }> }) {
  const me = await requireRole(['admin']);
  const { role: area } = await params;
  const sp = await searchParams;
  const term = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 60);
  const role = ROLES.includes(sp.role ?? '') ? sp.role! : '';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));

  const db = admin();
  const [{ data: memberships, error: membershipError }, { data: customers, error: customerError }] = await Promise.all([
    db.from('salon_memberships').select('user_id').eq('salon_id', me.salonId),
    db.from('salon_customers').select('customer_id').eq('salon_id', me.salonId)
  ]);
  if (membershipError || customerError) return <p role="alert" className="card text-sm text-danger">Could not determine accounts associated with this salon.</p>;
  const userIds = [...new Set([...(memberships ?? []).map((row: any) => row.user_id), ...(customers ?? []).map((row: any) => row.customer_id)])];
  let q = db.from('profiles').select('id,full_name,email,phone,role,suspended_at,created_at', { count: 'exact' }).is('deleted_at', null);
  q = userIds.length ? q.in('id', userIds) : q.in('id', ['00000000-0000-0000-0000-000000000000']);
  if (role) q = q.eq('role', role);
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data, count, error: profilesError } = await q.order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (profilesError) return <p role="alert" className="card text-sm text-danger">Could not load salon accounts.</p>;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams(); if (term) u.set('q', term); if (role) u.set('role', role); u.set('page', String(p));
    return `/app/${area}/users?${u}`;
  };

  return (
    <>
      <PageHeader title="Users" description="Change roles, suspend or restore accounts." actions={<a className="btn-ghost" href="/api/v1/admin/export/users">Export CSV</a>} />
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={term} placeholder="Search name, email or phone" className="field max-w-xs" />
        <select name="role" defaultValue={role} className="field !w-auto"><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select>
        <button className="btn">Search</button>
        {(term || role) && <Link href={`/app/${area}/users`} className="btn-ghost">Clear</Link>}
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} user{count === 1 ? '' : 's'}</p>

      {!data?.length ? <p className="card mt-4 text-sm text-muted">No users found.</p> : (
        <ul className="mt-4 space-y-2">
          {data.map((u: any) => (
            <li key={u.id} className={`card flex flex-wrap items-center justify-between gap-3 ${u.suspended_at ? 'opacity-70' : ''}`}>
              <div>
                <p className="font-medium">{u.full_name ?? '—'} {u.suspended_at && <span className="ml-2 rounded-full bg-danger/10 px-2 py-0.5 text-xs text-danger">suspended</span>}</p>
                <p className="text-sm text-muted">{u.email}{u.phone ? ` · +${u.phone}` : ''}</p>
                <p className="text-xs text-muted">Joined {fmtDateTime(u.created_at)}</p>
              </div>
              {u.id === me.userId
                ? <span className="rounded-full bg-brand/15 px-3 py-1 text-xs text-brand">you · {u.role}</span>
                : <UserActions id={u.id} name={u.full_name ?? u.email ?? 'this user'} role={u.role} suspended={!!u.suspended_at} />}
            </li>
          ))}
        </ul>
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
