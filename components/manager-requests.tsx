'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type RequestRow = {
  id: string; origin_branch_id: string; request_type: string; priority: string;
  title: string; description: string; status: string; response: string | null;
  assigned_admin_id?: string | null; incident_category?: string | null;
  incident_occurred_at?: string | null; resolution_summary?: string | null;
  resolved_at?: string | null; created_at: string; updated_at: string;
  salon_branches?: { name?: string; code?: string } | null;
};
type Branch = { id: string; name: string; code: string };
type AdminOption = { id: string; full_name: string | null; email: string | null };

const categories = [
  ['customer_safety','Customer safety'],['staff_safety','Staff safety'],
  ['property_damage','Property damage'],['cash_discrepancy','Cash discrepancy'],
  ['service_quality','Service quality'],['data_privacy','Data privacy'],
  ['system_outage','System outage'],['harassment','Harassment'],
  ['security','Security'],['other','Other']
];
const statuses = ['submitted','under_review','awaiting_information','approved','rejected','in_progress','completed'];

function label(value: string) { return value.replaceAll('_',' '); }

export function ManagerRequests({ requests, branches, admins = [], canManage }: {
  requests: RequestRow[]; branches: Branch[]; admins?: AdminOption[]; canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const submissionKey = useRef<string | null>(null);
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [requestType, setRequestType] = useState('staffing');
  const [priority, setPriority] = useState('normal');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [incidentCategory, setIncidentCategory] = useState('other');
  const [incidentOccurredAt, setIncidentOccurredAt] = useState('');

  async function send(payload: unknown, method: 'POST' | 'PATCH') {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/v1/manager-requests', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error?.message ?? 'Could not save request.');
      if (method === 'POST') submissionKey.current = null;
      setMessage('Saved successfully.');
      router.refresh();
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save request.');
      return false;
    } finally { setBusy(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      branchId, requestType, priority, title, description,
      idempotencyKey: submissionKey.current ?? (submissionKey.current = crypto.randomUUID())
    };
    if (requestType === 'incident_escalation') {
      payload.incidentCategory = incidentCategory;
      if (incidentOccurredAt) payload.incidentOccurredAt = new Date(incidentOccurredAt).toISOString();
    }
    if (await send(payload, 'POST')) { setTitle(''); setDescription(''); setIncidentOccurredAt(''); }
  }

  return <div className="space-y-6">
    {!canManage && <section className="card">
      <h2 className="font-semibold">Submit a request to the admin team</h2>
      <p className="mt-1 text-sm text-muted">Report staffing, resources, cross-branch support or an operational incident. Urgent safety or security risks should still be escalated directly to the responsible person immediately.</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Origin branch<select className="field mt-1" required value={branchId} onChange={e=>{ submissionKey.current = null; setBranchId(e.target.value); }}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="text-sm">Request type<select className="field mt-1" value={requestType} onChange={e=>{ submissionKey.current = null; setRequestType(e.target.value); }}>{[['staffing','Staffing'],['cross_branch_support','Cross-branch support'],['permanent_transfer','Permanent transfer'],['branch_resources','Branch resources'],['policy_change','Policy change'],['incident_escalation','Incident escalation'],['service_improvement','Service improvement'],['pricing_concern','Pricing concern'],['other','Other']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm">Priority<select className="field mt-1" value={priority} onChange={e=>{ submissionKey.current = null; setPriority(e.target.value); }}>{['low','normal','high','urgent'].map(x=><option key={x}>{x}</option>)}</select></label>
        {requestType === 'incident_escalation' && <>
          <label className="text-sm">Incident category<select className="field mt-1" required value={incidentCategory} onChange={e=>{ submissionKey.current = null; setIncidentCategory(e.target.value); }}>{categories.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          <label className="text-sm">When did it happen?<input className="field mt-1" type="datetime-local" value={incidentOccurredAt} onChange={e=>{ submissionKey.current = null; setIncidentOccurredAt(e.target.value); }} /></label>
        </>}
        <label className="text-sm sm:col-span-2">Title<input className="field mt-1" required minLength={3} maxLength={160} value={title} onChange={e=>{ submissionKey.current = null; setTitle(e.target.value); }} /></label>
        <label className="text-sm sm:col-span-2">Details<textarea className="field mt-1 min-h-28" required maxLength={5000} value={description} onChange={e=>{ submissionKey.current = null; setDescription(e.target.value); }} /></label>
        <div><button className="btn" disabled={busy || !branchId}>{busy ? 'Submitting…' : requestType === 'incident_escalation' ? 'Submit incident' : 'Submit request'}</button></div>
      </form>
    </section>}
    {message && <p role="status" className="text-sm text-muted">{message}</p>}
    <section>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{canManage ? 'Manager and incident inbox' : 'Your submitted requests'}</h2><span className="text-sm text-muted">{requests.length} records</span></div>
      {!requests.length ? <p className="card text-sm text-muted">No requests have been submitted.</p> : <ul className="space-y-3">{requests.map(r=><li className="card" key={r.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="font-semibold">{r.title}</p><p className="mt-1 text-xs text-muted">{r.salon_branches?.name ?? 'Branch'} · {label(r.request_type)} · {new Date(r.created_at).toLocaleString('en-KE')}</p></div>
          <div className="flex gap-2 text-xs"><span className="rounded-full bg-fg/5 px-2 py-1">{r.priority}</span><span className="rounded-full bg-brand/10 px-2 py-1 text-brand">{label(r.status)}</span></div>
        </div>
        {r.request_type === 'incident_escalation' && <div className="mt-3 rounded-lg border border-fg/10 p-3 text-sm">
          <p><strong>Incident:</strong> {categories.find(([v])=>v===r.incident_category)?.[1] ?? 'Uncategorised'}</p>
          {r.incident_occurred_at && <p className="mt-1"><strong>Occurred:</strong> {new Date(r.incident_occurred_at).toLocaleString('en-KE')}</p>}
          {r.resolved_at && <p className="mt-1"><strong>Resolved:</strong> {new Date(r.resolved_at).toLocaleString('en-KE')}</p>}
        </div>}
        <p className="mt-3 whitespace-pre-wrap text-sm">{r.description}</p>
        {r.response && <p className="mt-3 rounded-lg bg-fg/5 p-3 text-sm"><strong>Admin update:</strong> {r.response}</p>}
        {r.resolution_summary && <p className="mt-2 rounded-lg bg-fg/5 p-3 text-sm"><strong>Resolution:</strong> {r.resolution_summary}</p>}
        {canManage && <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted">Status<select className="field mt-1" aria-label="Request status" defaultValue={r.status} id={'status-'+r.id}>{statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
          <label className="text-xs text-muted">Assigned admin<select className="field mt-1" aria-label="Assigned admin" defaultValue={r.assigned_admin_id ?? ''} id={'assignee-'+r.id}><option value="">Unassigned</option>{admins.map(a=><option key={a.id} value={a.id}>{a.full_name || a.email || a.id}</option>)}</select></label>
          <label className="text-xs text-muted sm:col-span-2">Response / next action<input className="field mt-1" aria-label="Admin response" id={'response-'+r.id} defaultValue={r.response ?? ''} placeholder="Update for the submitting manager" maxLength={3000}/></label>
          {r.request_type === 'incident_escalation' && <label className="text-xs text-muted sm:col-span-2">Resolution summary (required to close)<textarea className="field mt-1 min-h-20" aria-label="Resolution summary" id={'resolution-'+r.id} defaultValue={r.resolution_summary ?? ''} maxLength={3000} placeholder="Record corrective action and outcome" /></label>}
          <div className="sm:col-span-2"><button className="btn-ghost" disabled={busy} onClick={()=>{
            const status=(document.getElementById('status-'+r.id) as HTMLSelectElement)?.value;
            const response=(document.getElementById('response-'+r.id) as HTMLInputElement)?.value;
            const assignedAdminId=(document.getElementById('assignee-'+r.id) as HTMLSelectElement)?.value || null;
            const resolutionSummary=r.request_type === 'incident_escalation' ? (document.getElementById('resolution-'+r.id) as HTMLTextAreaElement)?.value || null : undefined;
            void send({id:r.id,status,response,assignedAdminId,expectedUpdatedAt:r.updated_at,...(r.request_type === 'incident_escalation' ? {resolutionSummary} : {})},'PATCH');
          }}>Save update</button></div>
        </div>}
      </li>)}</ul>}
    </section>
  </div>;
}
