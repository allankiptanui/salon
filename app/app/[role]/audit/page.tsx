import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime, addDays, nairobiToday } from '@/lib/salon/dates';
import { dayRange } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';
const PAGE = 30;
const GROUPS = ['booking','appointment','service','staff','user','membership','customer','settings','broadcast','export','report','profile','branch','manager_request','admin_approval','payment','refund','incident'];
const ROLES = ['owner','admin','manager','staff','customer'];
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Audit({ searchParams, params }: { searchParams: Promise<{ group?: string; action?: string; actor?: string; role?: string; entity?: string; branch?: string; from?: string; to?: string; page?: string }>; params: Promise<{ role: string }> }) {
  const s = await requireRole(['admin']);
  const { role: area } = await params;
  const sp = await searchParams;
  const group = GROUPS.includes(sp.group ?? '') ? sp.group! : '';
  const action = (sp.action ?? '').trim().slice(0,80);
  const actor = UUID.test(sp.actor ?? '') ? sp.actor! : '';
  const memberRole = ROLES.includes(sp.role ?? '') ? sp.role! : '';
  const entity = (sp.entity ?? '').trim().slice(0,80);
  const branch = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '';
  const from = DATE.test(sp.from ?? '') ? sp.from! : '';
  const to = DATE.test(sp.to ?? '') ? sp.to! : '';
  const page = Math.max(1, Math.min(2000, Number(sp.page) || 1));
  const db = admin();
  let q = db.from('audit_logs').select('id,created_at,actor_id,action,entity,entity_id,meta', { count: 'exact' }).eq('salon_id', s.salonId);
  if (group) q = q.like('action', `${group}.%`);
  if (action) q = q.ilike('action', `%${action}%`);
  if (actor) q = q.eq('actor_id',actor);
  if (entity) q = q.ilike('entity',`%${entity}%`);
  if (branch) q = q.or(`meta->>branch_id.eq.${branch},entity_id.eq.${branch}`);
  if (from) q = q.gte('created_at',dayRange(from)[0]);
  if (to) q = q.lt('created_at',dayRange(to)[1]);
  if (memberRole) {
    const {data:members,error:roleError}=memberRole==='customer'
      ? await db.from('salon_customers').select('customer_id').eq('salon_id',s.salonId)
      : await db.from('salon_memberships').select('user_id').eq('salon_id',s.salonId).eq('role',memberRole);
    if(roleError) return <><PageHeader title="Audit log"/><p role="alert" className="card text-sm text-danger">Could not apply the role filter.</p></>;
    const ids=(members??[]).map((m:any)=>memberRole==='customer'?m.customer_id:m.user_id);
    q=q.in('actor_id',ids.length?ids:['00000000-0000-0000-0000-000000000000']);
  }
  const [{ data, count, error },{data:branches}] = await Promise.all([
    q.order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).order('name')
  ]);
  if(error) console.error('[audit] query failed:',error.message);
  const ids = [...new Set((data ?? []).map((r: any) => r.actor_id).filter(Boolean))];
  const { data: people } = ids.length ? await db.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] as any[] };
  const who = new Map((people ?? []).map((p: any) => [p.id, p.full_name || p.email]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const filters={...(group?{group}:{}),...(action?{action}:{}),...(actor?{actor}:{}),...(memberRole?{role:memberRole}:{}),...(entity?{entity}:{}),...(branch?{branch}:{}),...(from?{from}:{}),...(to?{to}:{})};
  const link = (p: number) => `/app/${area}/audit?${new URLSearchParams({...filters,page:String(p)})}`;
  const today = nairobiToday();

  return <>
    <PageHeader title="Audit log" description="Filter salon activity by actor, role, branch, action, record type and date. Entries cannot be edited or deleted from this app." />
    <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
      <form method="get" className="card grid w-full gap-3 sm:grid-cols-4">
        <label className="text-sm">Action group<select name="group" defaultValue={group} className="field mt-1"><option value="">All activity</option>{GROUPS.map(g=><option key={g} value={g}>{g.replaceAll('_',' ')}</option>)}</select></label>
        <label className="text-sm">Action contains<input name="action" defaultValue={action} className="field mt-1" maxLength={80} placeholder="e.g. suspend"/></label>
        <label className="text-sm">Actor user ID<input name="actor" defaultValue={actor} className="field mt-1" placeholder="UUID" /></label>
        <label className="text-sm">Actor role<select name="role" defaultValue={memberRole} className="field mt-1"><option value="">Any role</option>{ROLES.map(r=><option key={r} value={r}>{r}</option>)}</select></label>
        <label className="text-sm">Record type<input name="entity" defaultValue={entity} className="field mt-1" maxLength={80} placeholder="e.g. appointment"/></label>
        <label className="text-sm">Branch<select name="branch" defaultValue={branch} className="field mt-1"><option value="">All authorized branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="text-sm">From<input type="date" name="from" defaultValue={from||addDays(today,-30)} className="field mt-1"/></label>
        <label className="text-sm">To<input type="date" name="to" defaultValue={to||today} className="field mt-1"/></label>
        <div className="flex items-end gap-2"><button className="btn">Apply filters</button><Link href={`/app/${area}/audit`} className="btn-ghost">Clear</Link></div>
      </form>
      <form method="get" action="/api/v1/admin/export/audit" className="flex flex-wrap items-end gap-2">
        <input type="date" name="from" aria-label="Export from" className="field !w-auto" defaultValue={addDays(today,-30)} required />
        <input type="date" name="to" aria-label="Export to" className="field !w-auto" defaultValue={today} required />
        <button className="btn-ghost">Export CSV</button>
      </form>
    </div>
    <p className="mt-3 text-sm text-muted">{count??0} entries</p>
    {error?<p role="alert" className="card mt-4 text-sm text-danger">Audit records could not be loaded.</p>:!data?.length?<p className="card mt-4 text-sm text-muted">No activity matches these filters.</p>:(
      <div className="card mt-4 overflow-x-auto !p-0"><table className="w-full text-left text-sm">
        <thead className="border-b border-fg/10 text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Details</th></tr></thead>
        <tbody className="divide-y divide-fg/10">{data.map((r:any)=><tr key={r.id}>
          <td className="whitespace-nowrap px-4 py-3">{fmtDateTime(r.created_at)}</td>
          <td className="px-4 py-3">{who.get(r.actor_id)??(r.actor_id?'unknown user':'system')}</td>
          <td className="px-4 py-3 font-mono text-xs">{r.action}</td>
          <td className="px-4 py-3 text-xs text-muted">{r.entity}{r.entity_id?` ${String(r.entity_id).slice(0,8)}`:''}{r.meta&&Object.keys(r.meta).length?` · ${JSON.stringify(r.meta).slice(0,160)}`:''}</td>
        </tr>)}</tbody>
      </table></div>
    )}
    {pages>1&&<div className="mt-6 flex items-center justify-between text-sm">{page>1?<Link className="btn-ghost" href={link(page-1)}>Previous</Link>:<span/>}<span className="text-muted">Page {page} of {pages}</span>{page<pages?<Link className="btn-ghost" href={link(page+1)}>Next</Link>:<span/>}</div>}
  </>;
}
