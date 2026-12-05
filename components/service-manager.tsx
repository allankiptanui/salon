'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export type Svc = { id: string; name: string; description: string | null; duration_min: number; price: number; active: boolean };
const DURATIONS = Array.from({ length: 32 }, (_, i) => (i + 1) * 15);

function Row({ svc, onDone }: { svc?: Svc; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    const f = new FormData(e.currentTarget);
    const body = {
      name: String(f.get('name') ?? ''), description: String(f.get('description') ?? ''),
      durationMin: Number(f.get('duration')), price: Number(f.get('price')), active: f.get('active') === 'on'
    };
    const r = await fetch(svc ? `/api/v1/salon/manage/services/${svc.id}` : '/api/v1/salon/manage/services', {
      method: svc ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { if (!svc) (e.target as HTMLFormElement).reset(); onDone(); } else setError(j.error?.message ?? 'Could not save.');
  }
  async function del() {
    setBusy(true);
    const r = await fetch(`/api/v1/salon/manage/services/${svc!.id}`, { method: 'DELETE' });
    setBusy(false); setConfirmDel(false);
    if (r.ok) onDone(); else setError('Could not delete.');
  }

  return (
    <form onSubmit={save} className="card grid gap-3 sm:grid-cols-12">
      <div className="sm:col-span-4"><label className="label">Name</label><input name="name" className="field" defaultValue={svc?.name} required maxLength={80} /></div>
      <div className="sm:col-span-3"><label className="label">Duration</label>
        <select name="duration" className="field" defaultValue={svc?.duration_min ?? 60}>{DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}</select></div>
      <div className="sm:col-span-2"><label className="label">Price (KES)</label><input name="price" type="number" min={0} max={1000000} step={50} className="field" defaultValue={svc?.price ?? 0} required /></div>
      <div className="flex items-end sm:col-span-3"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={svc?.active ?? true} className="h-4 w-4 accent-[rgb(var(--brand))]" /> Bookable</label></div>
      <div className="sm:col-span-12"><label className="label">Description</label><input name="description" className="field" defaultValue={svc?.description ?? ''} maxLength={300} /></div>
      {error && <p role="alert" className="text-sm text-danger sm:col-span-12">{error}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-12">
        <button className="btn !min-h-9 !px-4" disabled={busy}>{svc ? 'Save' : 'Add service'}</button>
        {svc && <button type="button" className="btn-ghost !min-h-9 !px-4 text-danger" disabled={busy} onClick={() => setConfirmDel(true)}>Delete</button>}
      </div>
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="card w-full max-w-sm">
            <h3 className="font-semibold">Delete “{svc?.name}”?</h3>
            <p className="mt-2 text-sm text-muted">It disappears from booking. Past appointments keep their history.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setConfirmDel(false)}>Keep it</button>
              <button type="button" className="btn !bg-danger" onClick={del} disabled={busy}>Yes, delete</button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

export function ServiceManager({ services }: { services: Svc[] }) {
  const router = useRouter();
  const refresh = () => router.refresh();
  return (
    <div className="space-y-4">
      <div><h2 className="label">Add a service</h2><Row onDone={refresh} /></div>
      <h2 className="label !mt-8">Current services</h2>
      {services.length === 0 && <p className="card text-sm text-muted">No services yet.</p>}
      {services.map((s) => <Row key={s.id + s.name + s.price + s.duration_min + s.active} svc={s} onDone={refresh} />)}
    </div>
  );
}
