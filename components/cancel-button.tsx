'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';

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
      <ConfirmDialog open={open} title="Cancel this appointment?" description="The time will be released for other customers."
        confirmLabel="Yes, cancel" cancelLabel="Keep it" danger busy={busy} onConfirm={cancel} onCancel={() => setOpen(false)}>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </ConfirmDialog>
    </>
  );
}
