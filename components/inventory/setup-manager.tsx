'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { LOCATION_TYPES } from '@/lib/salon/inventory';
import { inventoryApi } from './api';

type Category = { id: string; name: string; active: boolean };
type Location = { id: string; branch_id: string; name: string; location_type: string; active: boolean };
type Branch = { id: string; name: string };
const TYPE_LABEL: Record<string, string> = { stockroom: 'Stockroom', retail_floor: 'Retail display', backbar: 'Backbar / station', quarantine: 'Quarantine (damaged)' };

function useRun() {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<{ ok: boolean; message?: string }>, success: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) {
      toast(r.message ?? 'Could not save.', 'error');
      return false;
    }
    toast(success);
    router.refresh();
    return true;
  }
  return { busy, run };
}

function InlineName({ value, onSave, busy }: { value: string; onSave: (name: string) => Promise<boolean>; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(value);
  if (!editing) return <><span className="font-medium">{value}</span><button type="button" className="ml-2 text-xs text-brand underline" onClick={() => { setName(value); setEditing(true); }}>Rename</button></>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <input className="field !min-h-9 w-48" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="New name" />
      <button type="button" className="btn btn-sm" disabled={busy || name.trim().length < 2} onClick={async () => { if (await onSave(name.trim())) setEditing(false); }}>Save</button>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
    </span>
  );
}

export function CategoryManager({ categories }: { categories: Category[] }) {
  const { busy, run } = useRun();
  const [name, setName] = useState('');
  return (
    <section className="card space-y-4">
      <h3 className="font-display text-xl font-semibold">Product categories</h3>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => inventoryApi('POST', '/api/v1/salon/inventory/categories', { name: name.trim() }).then((r) => ({ ok: r.ok, message: r.ok ? undefined : r.message })), 'Category added.')) setName(''); }}>
        <label className="text-sm">New category<input className="field mt-1 w-64" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hair colour" /></label>
        <button className="btn" disabled={busy || name.trim().length < 2}>Add category</button>
      </form>
      {categories.length === 0 ? <p className="text-sm text-muted">No categories yet.</p> : (
        <ul className="divide-y divide-line">
          {categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className={c.active ? '' : 'text-muted line-through'}>
                <InlineName value={c.name} busy={busy} onSave={(n) => run(() => inventoryApi('PATCH', `/api/v1/salon/inventory/categories/${c.id}`, { name: n }).then((r) => ({ ok: r.ok, message: r.ok ? undefined : r.message })), 'Category renamed.')} />
              </span>
              <button type="button" className="btn-ghost btn-sm" disabled={busy}
                onClick={() => run(() => inventoryApi('PATCH', `/api/v1/salon/inventory/categories/${c.id}`, { active: !c.active }).then((r) => ({ ok: r.ok, message: r.ok ? undefined : r.message })), c.active ? 'Category archived.' : 'Category restored.')}>
                {c.active ? 'Archive' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function LocationManager({ locations, branches }: { locations: Location[]; branches: Branch[] }) {
  const { busy, run } = useRun();
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [name, setName] = useState('');
  const [type, setType] = useState<(typeof LOCATION_TYPES)[number]>('stockroom');
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? 'Branch';
  return (
    <section className="card space-y-4">
      <h3 className="font-display text-xl font-semibold">Stock locations</h3>
      <p className="text-sm text-muted">Locations are the physical places stock is kept inside a branch, such as the stockroom, retail display or a treatment station.</p>
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => inventoryApi('POST', '/api/v1/salon/inventory/locations', { branchId, name: name.trim(), locationType: type }).then((r) => ({ ok: r.ok, message: r.ok ? undefined : r.message })), 'Location added.')) setName(''); }}>
        <label className="text-sm">Branch<select className="field mt-1" value={branchId} onChange={(e) => setBranchId(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="text-sm">Name<input className="field mt-1" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Colour station" /></label>
        <label className="text-sm">Type<select className="field mt-1" value={type} onChange={(e) => setType(e.target.value as typeof type)}>{LOCATION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
        <div className="flex items-end"><button className="btn w-full" disabled={busy || !branchId || name.trim().length < 2}>Add location</button></div>
      </form>
      {locations.length === 0 ? <p className="text-sm text-muted">No locations yet. Add a stockroom for each branch before recording stock.</p> : (
        <ul className="divide-y divide-line">
          {locations.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className={l.active ? '' : 'text-muted line-through'}>
                <InlineName value={l.name} busy={busy} onSave={(n) => run(() => inventoryApi('PATCH', `/api/v1/salon/inventory/locations/${l.id}`, { name: n }).then((r) => ({ ok: r.ok, message: r.ok ? undefined : r.message })), 'Location renamed.')} />
                <span className="ml-2 text-xs text-muted">{branchName(l.branch_id)} · {TYPE_LABEL[l.location_type] ?? l.location_type}</span>
              </span>
              <button type="button" className="btn-ghost btn-sm" disabled={busy}
                onClick={() => run(() => inventoryApi('PATCH', `/api/v1/salon/inventory/locations/${l.id}`, { active: !l.active }).then((r) => ({ ok: r.ok, message: r.ok ? undefined : r.message })), l.active ? 'Location archived.' : 'Location restored.')}>
                {l.active ? 'Archive' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
