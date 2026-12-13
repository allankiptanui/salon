'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';
import { nextActions, type Action } from '@/lib/salon/staff';

export function StatusActions({ id, status, startsAt, paymentStatus = 'unpaid' }: { id: string; status: string; startsAt: string; paymentStatus?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const actions = nextActions(status, startsAt, paymentStatus);
  if (!actions.length) {
    if (status === 'in_service' && paymentStatus !== 'paid') {
      return <p className="mt-3 text-xs text-muted">Service is in progress. The remaining balance must be recorded as paid before completion can be confirmed.</p>;
    }
    return null;
  }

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
      <ConfirmDialog open={!!pending} title={`${pending?.label ?? ''} this appointment?`} description="The customer will be notified. This cannot be undone."
        confirmLabel={`Yes, ${pending?.label.toLowerCase() ?? ''}`} danger busy={busy}
        onConfirm={() => pending && run(pending)} onCancel={() => setPending(null)} />
    </div>
  );
}
