'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type RequestRow = {
  id: string; origin_branch_id: string; request_type: string; priority: string;
  title: string; description: string; status: string; response: string | null;
  created_at: string; salon_branches?: { name?: string; code?: string } | null;
};
type Branch = { id: string; name: string; code: string };

export function ManagerRequests({ requests, branches, canManage }: {
  requests: RequestRow[]; branches: Branch[]; canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [requestType, setRequestType] = useState('staffing');
  const [priority, setPriority] = useState('normal');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  async function send(payload: unknown, method: 'POST' | 'PATCH') {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/v1/manager-requests', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error?.message ?? 'Could not save request.');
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
    if (await send({ branchId, requestType, priority, title, description }, 'POST')) {
      setTitle(''); setDescription('');
    }
  }

  return <div className="space-y-6">
    {!canManage && <section className="card">
      <h2 className="font-semibold">Submit a request to the admin team</h2>
      <p className="mt-1 text-sm text-muted">Use this workflow for staffing, cross-branch support, transfers, resources, policy suggestions and operational escalations.</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Origin branch<select className="field mt-1" required value={branchId} onChange={e=>setBranchId(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="text-sm">Request type<select className="field mt-1" value={requestType} onChange={e=>setRequestType(e.target.value)}>{[['staffing','Staffing'],['cross_branch_support','Cross-branch support'],['permanent_transfer','Permanent transfer'],['branch_resources','Branch resources'],['policy_change','Policy change'],['incident_escalation','Incident escalation'],['service_improvement','Service improvement'],['pricing_concern','Pricing concern'],['other','Other']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm">Priority<select className="field mt-1" value={priority} onChange={e=>setPriority(e.target.value)}>{['low','normal','high','urgent'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="text-sm sm:col-span-2">Title<input className="field mt-1" required minLength={3} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} /></label>
        <label className="text-sm sm:col-span-2">Details<textarea className="field mt-1 min-h-28" required maxLength={5000} value={description} onChange={e=>setDescription(e.target.value)} /></label>
        <div><button className="btn" disabled={busy || !branchId}>{busy ? 'Submitting…' : 'Submit request'}</button></div>
      </form>
    </section>}
    {message && <p role="status" className="text-sm text-muted">{message}</p>}
    <section>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{canManage ? 'Manager request inbox' : 'Your submitted requests'}</h2><span className="text-sm text-muted">{requests.length} records</span></div>
      {!requests.length ? <p className="card text-sm text-muted">No requests have been submitted.</p> : <ul className="space-y-3">{requests.map(r=><li className="card" key={r.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="font-semibold">{r.title}</p><p className="mt-1 text-xs text-muted">{r.salon_branches?.name ?? 'Branch'} · {r.request_type.replaceAll('_',' ')} · {new Date(r.created_at).toLocaleString('en-KE')}</p></div>
          <div className="flex gap-2 text-xs"><span className="rounded-full bg-fg/5 px-2 py-1">{r.priority}</span><span className="rounded-full bg-brand/10 px-2 py-1 text-brand">{r.status.replaceAll('_',' ')}</span></div>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm">{r.description}</p>
        {r.response && <p className="mt-3 rounded-lg bg-fg/5 p-3 text-sm"><strong>Admin response:</strong> {r.response}</p>}
        {canManage && <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
          <select className="field" aria-label="Request status" defaultValue={r.status} id={'status-'+r.id}>{['submitted','under_review','awaiting_information','approved','rejected','in_progress','completed'].map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select>
          <input className="field" aria-label="Admin response" id={'response-'+r.id} defaultValue={r.response ?? ''} placeholder="Response or next action" maxLength={3000}/>
          <button className="btn-ghost" disabled={busy} onClick={()=>{
            const status=(document.getElementById('status-'+r.id) as HTMLSelectElement)?.value;
            const response=(document.getElementById('response-'+r.id) as HTMLInputElement)?.value;
            void send({id:r.id,status,response},'PATCH');
          }}>Update</button>
        </div>}
      </li>)}</ul>}
    </section>
  </div>;
}
