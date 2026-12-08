import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { UserActions } from '@/components/user-actions';
import { ReceptionistOnboarding } from '@/components/receptionist-onboarding';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';
import { GlobalAccountControls } from '@/components/global-account-controls';

export const dynamic = 'force-dynamic';
const PAGE = 20;
const ROLES = ['customer', 'staff', 'receptionist', 'manager', 'admin', 'owner'];

export default async function Users({ searchParams, params }: { searchParams: Promise<{ q?: string; role?: string; page?: string }>; params: Promise<{ role: string }> }) {
  const me = await requireRole(['admin']);
  const { role: area } = await params;
  const sp = await searchParams;
  const term = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().toLowerCase().slice(0, 60);
  const role = ROLES.includes(sp.role ?? '') ? sp.role! : '';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();
  const [{ data: memberships, error: memberError }, { data: customers, error: customerError }, { data: branches, error: branchError }, { data: assignments, error: assignmentError }] = await Promise.all([
    db.from('salon_memberships').select('user_id,role,active').eq('salon_id', me.salonId),
    db.from('salon_customers').select('customer_id,active').eq('salon_id', me.salonId),
    db.from('salon_branches').select('id,name,code').eq('salon_id', me.salonId).eq('active', true).order('name'),
    db.from('salon_branch_assignments').select('user_id,branch_id,active').eq('salon_id', me.salonId)
  ]);
  if (memberError || customerError || branchError || assignmentError) throw new Error('salon_users_unavailable');
  const ids = [...new Set([...(memberships ?? []).map((m: any) => m.user_id), ...(customers ?? []).map((c: any) => c.customer_id)])];
  const { data: profiles, error } = ids.length
    ? await db.from('profiles').select('id,full_name,email,phone,created_at,suspended_at').in('id', ids).is('deleted_at', null)
    : { data: [], error: null };
  if (error) throw new Error('salon_user_profiles_unavailable');
  const memberById = new Map((memberships ?? []).map((m: any) => [m.user_id, m]));
  const customerById = new Map((customers ?? []).map((m: any) => [m.customer_id, m]));
  const branchIdsByUser = new Map<string, string[]>();
  for (const a of assignments ?? []) if (a.active) branchIdsByUser.set(a.user_id, [...(branchIdsByUser.get(a.user_id) ?? []), a.branch_id]);
  const people = (profiles ?? []).map((p: any) => {
    const member: any = memberById.get(p.id);
    const customer: any = customerById.get(p.id);
    const salonRole = member ? member.role : 'customer';
    const active = member ? member.active : customer?.active;
    return { ...p, role: salonRole, active: !!active, salon_inactive: !active, global_suspended_at: p.suspended_at };
  }).filter((p: any) =>
    (!role || p.role === role) &&
    (!term || [p.full_name, p.email, p.phone].some((v) => String(v ?? '').toLowerCase().includes(term)))
  );
  const onboardingCandidates = (profiles ?? []).map((p: any) => {
    const member: any = memberById.get(p.id);
    const customer: any = customerById.get(p.id);
    return { id: p.id, name: p.full_name ?? 'Unnamed account', email: p.email ?? null,
      role: member?.role ?? 'customer', receptionistAccess: member?.role === 'receptionist' && !!member.active,
      branchIds: branchIdsByUser.get(p.id) ?? [] };
  }).filter((p: any) => p.id !== me.userId);
  const count = people.length;
  const data = people.slice((page - 1) * PAGE, page * PAGE);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams(); if (term) u.set('q', term); if (role) u.set('role', role); u.set('page', String(p));
    return `/app/${area}/users?${u}`;
  };

  return (
    <>
      <PageHeader title="Users" description="Manage salon accounts, roles and access." actions={<a className="btn-ghost" href="/api/v1/admin/export/users">Export CSV</a>} />
      <div className="mb-6"><ReceptionistOnboarding candidates={onboardingCandidates} branches={(branches ?? []) as any[]} /></div>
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
            <li key={u.id} className={`card flex flex-wrap items-center justify-between gap-3 ${(u.salon_inactive || u.global_suspended_at) ? 'opacity-70' : ''}`}>
              <div>
                <p className="font-medium">{u.full_name ?? '—'} {(u.salon_inactive || u.global_suspended_at) && <span className="ml-2 rounded-full bg-danger/10 px-2 py-0.5 text-xs text-danger">{u.global_suspended_at ? 'globally suspended' : 'salon access inactive'}</span>}</p>
                <p className="text-sm text-muted">{u.email}{u.phone ? ` · +${u.phone}` : ''}</p>
                <p className="text-xs text-muted">Joined {fmtDateTime(u.created_at)}</p>
              </div>
              {u.id === me.userId
                ? <span className="rounded-full bg-brand/15 px-3 py-1 text-xs text-brand">you · {u.role}</span>
                : u.role === 'owner' || (me.authority !== 'owner' && u.role === 'admin')
                  ? <span className="rounded-full bg-fg/5 px-3 py-1 text-xs text-muted">Protected · {u.role}</span>
                  : <UserActions id={u.id} name={u.full_name ?? u.email ?? 'this user'} role={u.role} suspended={!!u.salon_inactive} canPromoteAdmin={me.authority === 'owner'} />}
              {u.id !== me.userId && <GlobalAccountControls userId={u.id} role={u.role} globalSuspended={!!u.global_suspended_at} canGlobalSuspend={me.authority === 'owner'} branches={(branches ?? []).map((b: any) => ({ id: b.id, name: b.name, active: (branchIdsByUser.get(u.id) ?? []).includes(b.id) }))} />}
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
