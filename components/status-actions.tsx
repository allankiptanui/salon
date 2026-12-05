'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { nextActions, type Action } from '@/lib/salon/staff';

export function StatusActions({ id, status, startsAt }: { id: string; status: string; startsAt: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const actions = nextActions(status, startsAt);
  if (!actions.length) return null;

  async function run(a: Action) {
    setBusy(true); setError('');
    const r = await fetch(`/api/v1/salon/appointments/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: a.status })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setPending(null); router.refresh(); } else { setError(j.error?.message ?? 'Could not update.'); setPending(null); }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <button key={a.status} disabled={busy}
            className={a.destructive ? 'btn-ghost !min-h-9 !px-4 text-danger' : 'btn !min-h-9 !px-4'}
            onClick={() => (a.destructive ? setPending(a) : run(a))}>
            {a.label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      {pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="card w-full max-w-sm">
            <h3 className="font-semibold">{pending.label} this appointment?</h3>
            <p className="mt-2 text-sm text-muted">The customer will be notified. This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={busy} onClick={() => setPending(null)}>Go back</button>
              <button className="btn !bg-danger" disabled={busy} onClick={() => run(pending)}>{busy ? 'Working…' : `Yes, ${pending.label.toLowerCase()}`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
