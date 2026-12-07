'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { kes } from '@/lib/salon/format';

export function RecordBalancePayment({ appointmentId, role = 'manager' }: { appointmentId: string; role?: 'receptionist' | 'manager' | 'admin' }) {
  const router = useRouter();
  const [method, setMethod] = useState<'card' | 'mpesa'>(role === 'receptionist' ? 'card' : 'mpesa');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const key = useRef('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    if (!key.current) key.current = crypto.randomUUID();
    try {
      const response = await fetch(`/api/v1/salon/appointments/${appointmentId}/payments/balance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify({ method, reference: reference.trim() || undefined })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(body.error?.message ?? 'Could not record the balance payment.');
        return;
      }
      const amount = body.data?.amount;
      setMessage(`Balance payment recorded${amount ? ` · ${kes(amount)}` : ''}.`);
      router.refresh();
    } catch {
      setMessage('Network error. Retry safely using the same form.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-line bg-card p-3">
      <p className="text-sm font-medium">Record remaining non-cash balance at salon</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[9rem_1fr_auto]">
        <select className="field" value={method} onChange={(event) => setMethod(event.target.value as typeof method)} disabled={busy}>
          <option value="card">Card</option>
          {role !== 'receptionist' && <option value="mpesa">M-Pesa</option>}
        </select>
        <input className="field" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional transaction reference" maxLength={100} disabled={busy} />
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Record received payment'}</button>
      </div>
      {role === 'receptionist' && <p className="mt-2 text-xs text-muted">Reception can record card settlements. Cash balances use the cash collection form; other methods require manager handling.</p>}
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </form>
  );
}
