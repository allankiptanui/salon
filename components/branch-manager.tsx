'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';

type Branch = {
  id: string; name: string; code: string; address: string | null; phone: string | null;
  timezone: string; active: boolean; is_primary: boolean; created_at: string;
};
type Form = { name: string; code: string; address: string; phone: string; timezone: string };
const empty: Form = { name: '', code: '', address: '', phone: '', timezone: 'Africa/Nairobi' };

export function BranchManager({ branches, authority }: { branches: Branch[]; authority: 'owner' | 'admin' }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Form>(empty);
  const [pending, setPending] = useState<Branch | null>(null);
  const [busy, setBusy] = useState(false);
  const [deactivationReason, setDeactivationReason] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(url: string, method: 'POST' | 'PATCH', payload: unknown) {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error?.message ?? 'Could not save branch changes.');
      setMessage({ ok: true, text: result.data?.pendingApproval ? 'Branch deactivation request sent to the owner for approval.' : 'Branch changes saved.' });
      router.refresh();
      return true;
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not save branch changes.' });
      return false;
    } finally { setBusy(false); }
  }

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (await send('/api/v1/admin/branches', 'POST', form)) setForm(empty);
  }
  async function saveEdit(branch: Branch) {
    if (await send('/api/v1/admin/branches', 'PATCH', {
      id: branch.id, changes: editForm
    })) setEditing(null);
  }
  async function update(branch: Branch, changes: Record<string, unknown>) {
    await send('/api/v1/admin/branches', 'PATCH', { id: branch.id, changes: { ...changes, ...(changes.active === false ? { approvalReason: deactivationReason } : {}) } });
    setPending(null); setDeactivationReason('');
  }
  function startEdit(branch: Branch) {
    setEditing(branch.id);
    setEditForm({ name: branch.name, code: branch.code, address: branch.address ?? '', phone: branch.phone ?? '', timezone: branch.timezone });
    setMessage(null);
  }

  return (
    <div className="space-y-6">
      <section className="card">
        <h2 className="font-semibold">Add a branch</h2>
        <p className="mt-1 text-sm text-muted">Create another salon location under this salon. New branches start active and do not replace the primary branch.</p>
        <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Branch name<input className="field mt-1" required maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Westlands" /></label>
          <label className="text-sm">Branch code<input className="field mt-1 uppercase" required minLength={2} maxLength={12} pattern="[A-Za-z0-9_-]+" value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. WEST" /></label>
          <label className="text-sm">Address<input className="field mt-1" maxLength={200} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></label>
          <label className="text-sm">Phone<input className="field mt-1" maxLength={30} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="text-sm sm:col-span-2">Timezone<input className="field mt-1" required maxLength={80} value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })} /></label>
          <div className="sm:col-span-2"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Create branch'}</button></div>
        </form>
      </section>

      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-xl border p-3 text-sm ${message.ok ? 'border-ok/30 text-ok' : 'border-danger/30 text-danger'}`}>{message.text}</p>}

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Salon branches</h2><span className="text-sm text-muted">{branches.length} total</span></div>
        {!branches.length ? <p className="card text-sm text-muted">No branches found.</p> : <ul className="space-y-3">
          {branches.map(branch => <li key={branch.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{branch.name}</p>
                  <span className="rounded-full bg-fg/5 px-2 py-0.5 text-xs">{branch.code}</span>
                  {branch.is_primary && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs text-brand">Primary</span>}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${branch.active ? 'bg-ok/10 text-ok' : 'bg-danger/10 text-danger'}`}>{branch.active ? 'Active' : 'Inactive'}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{branch.address || 'No address'}{branch.phone ? ` · ${branch.phone}` : ''}</p>
                <p className="text-xs text-muted">{branch.timezone}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => editing === branch.id ? setEditing(null) : startEdit(branch)}>{editing === branch.id ? 'Close' : 'Edit'}</button>
                {!branch.is_primary && branch.active && <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => update(branch, { is_primary: true })}>Make primary</button>}
                {!branch.is_primary && <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => branch.active ? (setDeactivationReason(''),setPending(branch)) : update(branch, { active: true })}>{branch.active ? 'Deactivate' : 'Activate'}</button>}
              </div>
            </div>
            {editing === branch.id && <form className="mt-4 grid gap-3 border-t border-fg/10 pt-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); saveEdit(branch); }}>
              <label className="text-sm">Branch name<input className="field mt-1" required maxLength={120} value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} /></label>
              <label className="text-sm">Branch code<input className="field mt-1 uppercase" required minLength={2} maxLength={12} pattern="[A-Za-z0-9_-]+" value={editForm.code} onChange={e => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })} /></label>
              <label className="text-sm">Address<input className="field mt-1" maxLength={200} value={editForm.address} onChange={e => setEditForm({ ...editForm, address: e.target.value })} /></label>
              <label className="text-sm">Phone<input className="field mt-1" maxLength={30} value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} /></label>
              <label className="text-sm sm:col-span-2">Timezone<input className="field mt-1" required maxLength={80} value={editForm.timezone} onChange={e => setEditForm({ ...editForm, timezone: e.target.value })} /></label>
              <div className="sm:col-span-2"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save branch'}</button></div>
            </form>}
          </li>)}
        </ul>}
      </section>

      <ConfirmDialog open={!!pending} title={authority === 'owner' ? 'Deactivate this branch?' : 'Request branch deactivation?'} description={pending ? `${pending.name} cannot be deactivated while active stylists or future bookings remain. ${authority === 'owner' ? 'Your confirmation will deactivate it.' : 'The owner must approve this request.'}` : ''} confirmLabel={authority === 'owner' ? 'Deactivate branch' : 'Submit request'} danger busy={busy} onConfirm={() => pending && update(pending, { active: false })} onCancel={() => {setPending(null);setDeactivationReason('');}}>
        <label className="mt-3 block text-sm">Reason for deactivation<textarea className="field mt-1 min-h-20" minLength={5} maxLength={1000} value={deactivationReason} onChange={e=>setDeactivationReason(e.target.value)} placeholder="Explain why this branch should be deactivated." /></label>
      </ConfirmDialog>
    </div>
  );
}
