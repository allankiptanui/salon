'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { kes } from '@/lib/salon/format';

export function RecordBalancePayment({ appointmentId }: { appointmentId: string }) {
  const router = useRouter();
  const [method, setMethod] = useState<'cash' | 'card' | 'mpesa'>('cash');
  const [reference, setReference] = useState('');
  const [cashReceived, setCashReceived] = useState(false);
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
      <p className="text-sm font-medium">Record remaining balance at salon</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[9rem_1fr_auto]">
        <select className="field" value={method} onChange={(event) => { setMethod(event.target.value as typeof method); setCashReceived(false); }} disabled={busy}>
          <option value="cash">Cash</option>
          <option value="card">Card</option>
          <option value="mpesa">M-Pesa</option>
        </select>
        {method === 'mpesa' ? (
          <input className="field" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="M-Pesa receipt number" maxLength={100} required disabled={busy} />
        ) : (
          <input className="field" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional transaction reference" maxLength={100} disabled={busy} />
        )}
        <button className="btn" type="submit" disabled={busy || (method === 'cash' && !cashReceived)}>{busy ? 'Saving…' : 'Record received payment'}</button>
      </div>
      {method === 'cash' && <label className="mt-2 flex items-start gap-2 text-xs text-muted"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={cashReceived} onChange={(event) => setCashReceived(event.target.checked)} disabled={busy} required />I confirm the cash has physically been received from the customer. This action records the payment in the salon ledger.</label>}
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </form>
  );
}
