'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Entry = {
  id: string; branchId: string; branch: string; queueNumber: string; customerName: string;
  phone: string; service: string; age: number; price: number; currency: string;
  status: string; checkedInAt: string; position: number;
};

export function StaffQueue({ entries }: { entries: Entry[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function action(id: string, value: 'call'|'return_to_queue'|'left'|'cancel') {
    setBusy(id); setError('');
    try {
      const response = await fetch('/api/v1/salon/queue', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: value })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error?.message ?? 'Queue action failed.'); return; }
      router.refresh();
    } catch { setError('Network error. Please retry.'); }
    finally { setBusy(''); }
  }
  return <section className="space-y-3">
    {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
    {!entries.length ? <div className="card text-sm text-muted">There are no active QR walk-ins in this branch.</div> : entries.map((entry) => (
      <article key={entry.id} className="card space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{entry.branch} · {entry.queueNumber} · Position {entry.position}</p>
            <h2 className="mt-1 font-semibold">{entry.customerName}</h2>
            <p className="text-sm text-muted">{entry.phone} · {entry.service}</p>
            <p className="text-xs text-muted">{entry.age} years · Checked in {new Date(entry.checkedInAt).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})}</p>
          </div>
          <div className="text-right">
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium">{entry.status.replaceAll('_',' ')}</span>
            <p className="mt-2 text-sm font-semibold">{entry.currency} {entry.price.toLocaleString()}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {entry.status === 'waiting' && <button className="btn" disabled={!!busy} onClick={() => action(entry.id,'call')}>{busy===entry.id?'Saving…':'Call customer'}</button>}
          {['called','offered'].includes(entry.status) && <button className="btn-ghost" disabled={!!busy} onClick={() => action(entry.id,'return_to_queue')}>Return to queue</button>}
          <button className="btn-ghost" disabled={!!busy} onClick={() => action(entry.id,'left')}>Mark left</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => action(entry.id,'cancel')}>Cancel</button>
        </div>
      </article>
    ))}
  </section>;
}
