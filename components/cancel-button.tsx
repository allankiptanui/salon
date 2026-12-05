'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function CancelButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function cancel() {
    setBusy(true); setError('');
    const r = await fetch(`/api/v1/salon/appointments/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'cancelled' })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setOpen(false); router.refresh(); } else setError(j.error?.message ?? 'Could not cancel.');
  }

  return (
    <>
      <button className="btn-ghost !min-h-9 !px-4 text-danger" onClick={() => setOpen(true)}>Cancel</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby={`c-${id}`}>
          <div className="card w-full max-w-sm">
            <h3 id={`c-${id}`} className="font-semibold">Cancel this appointment?</h3>
            <p className="mt-2 text-sm text-muted">The time will be released for other customers.</p>
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setOpen(false)} disabled={busy}>Keep it</button>
              <button className="btn !bg-danger" onClick={cancel} disabled={busy}>{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
