'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { kes } from '@/lib/salon/format';

export function RecordCashPayment({ appointmentId, amountDue, paymentStatus, drawerSessionId, role = 'receptionist' }: {
  appointmentId: string;
  amountDue: number;
  paymentStatus: 'unpaid' | 'deposit_paid';
  drawerSessionId: string | null;
  role?: string;
}) {
  const router = useRouter();
  const [received, setReceived] = useState(String(amountDue));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [receipt, setReceipt] = useState<{ number: string; paymentId: string; applied: number; change: number } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [key, setKey] = useState('');
  useEffect(() => { setReceived(String(amountDue)); }, [amountDue]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(received);
    if (!drawerSessionId) { setMessage('Open the branch cash drawer before recording a cash payment.'); return; }
    if (!Number.isSafeInteger(amount) || amount < 1) { setMessage('Enter the actual cash amount received in whole KES.'); return; }
    if (!confirmed) { setMessage('Confirm that the physical cash has been received.'); return; }
    setBusy(true); setMessage(''); setReceipt(null);
    const requestKey = key || crypto.randomUUID();
    setKey(requestKey);
    try {
      const response = await fetch(`/api/v1/salon/appointments/${appointmentId}/payments/cash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestKey },
        body: JSON.stringify({ amountReceived: amount, confirmedCashReceived: true })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(body.error?.message ?? 'Could not record the cash payment.');
        if (response.status === 409 && body.error?.code === 'idempotency_key_conflict') setKey('');
        return;
      }
      setReceipt({ number: body.data.receiptNumber, paymentId: body.data.paymentId, applied: body.data.amountApplied, change: body.data.changeDue });
      setMessage(body.data.paymentStatus === 'unpaid'
        ? 'Partial deposit recorded. The booking remains awaiting the required deposit.'
        : body.data.paymentStatus === 'deposit_paid'
          ? 'Deposit requirement met. The appointment is now secured.'
          : 'Full payment received. The appointment is paid in full.');
      setKey(''); setConfirmed(false);
      router.refresh();
    } catch {
      setMessage('Network error. Retry safely; the same request key prevents duplicate cash postings.');
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-line bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-sm font-medium">Collect cash {paymentStatus === 'unpaid' ? 'deposit' : 'balance'}</p>
          <p className="mt-1 text-xs text-muted">Outstanding to secure/settle: {kes(amountDue)}. Enter the physical amount handed over.</p></div>
        {!drawerSessionId && <a className="text-xs font-medium underline" href={`/app/${role}/cash`}>Open branch cash drawer</a>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <input className="field max-w-48" type="number" min="1" step="1" inputMode="numeric" value={received}
          onChange={(e) => setReceived(e.target.value)} disabled={busy} required aria-label="Actual cash received in KES" />
        <button className="btn" type="submit" disabled={busy || !drawerSessionId || !confirmed}>{busy ? 'Recording…' : 'Record cash received'}</button>
      </div>
      <label className="mt-2 flex items-start gap-2 text-xs text-muted">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} disabled={busy} required />
        I confirm I physically received this cash from the customer and will return any calculated change
      </label>
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
      {receipt && <div className="mt-3 rounded-lg bg-ok/10 p-3 text-sm">
        <p className="font-semibold">Digital receipt · {receipt.number}</p>
        <p>Applied to appointment: {kes(receipt.applied)}</p>
        <p>Change to return: {kes(receipt.change)}</p>
        <a className="mt-2 inline-block font-medium underline" href={`/app/${role}/receipts/${receipt.paymentId}`} target="_blank" rel="noreferrer">Open printable receipt</a>
      </div>}
    </form>
  );
}
