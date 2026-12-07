'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { kes } from '@/lib/salon/format';

type Payment = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  mpesa_receipt_number: string | null;
  created_at: string;
  completed_at: string | null;
  receipt_number?: string | null;
  amount_received?: number | null;
  change_due?: number | null;
  refund_request_status?: string | null;
};

export function PaymentHistory({ appointmentId, role = 'customer', cashSessionId = null, canRefund = false, canReconcile = false, refundRole = 'admin' }: { appointmentId: string; role?: string; cashSessionId?: string | null; canRefund?: boolean; canReconcile?: boolean; refundRole?: 'admin' | 'manager' }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [reason, setReason] = useState('');
  const [refundReference, setRefundReference] = useState('');
  const [refundPaymentId, setRefundPaymentId] = useState('');
  const [cashReturned, setCashReturned] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    try {
      const response = await fetch(`/api/v1/salon/appointments/${appointmentId}/payments/mpesa`, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Could not load payment history.');
      setPayments(Array.isArray(body.data) ? body.data : []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load payment history.');
    } finally {
      setLoading(false);
    }
  }

  async function toggle() {
    const next = !open;
    setOpen(next);
    setMessage('');
    if (next && payments.length === 0) await load();
  }

  async function checkProviderStatus(paymentId: string) {
    setLoading(true);
    setMessage('');
    try {
      const response = await fetch(`/api/v1/salon/payments/${paymentId}/reconcile`, { method: 'POST' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Could not query Safaricom.');
      setMessage(body.data?.message ?? 'Safaricom status checked. The payment ledger still awaits its verified callback.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not query Safaricom.');
    } finally {
      setLoading(false);
    }
  }

  async function recordRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!refundPaymentId) return;
    setLoading(true);
    setMessage('');
    try {
      const selectedPayment = payments.find((payment) => payment.id === refundPaymentId);
      if (selectedPayment?.provider === 'cash' && !cashSessionId) throw new Error('Open the original branch cash drawer before issuing a cash refund.');
      const response = selectedPayment?.provider === 'cash'
        ? await fetch('/api/v1/salon/cash', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'refund', paymentId: refundPaymentId, sessionId: cashSessionId, reason, reference: refundReference || undefined, cashReturned })
          })
        : await fetch(`/api/v1/salon/payments/${refundPaymentId}/refund`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason, refundReference })
          });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Could not record refund.');
      setMessage(body.data?.requestSubmitted || body.data?.status === 'pending' ? 'Refund request submitted for admin approval. Do not hand cash back until the approval is completed.' : 'Refund recorded in the payment ledger and branch cash drawer.');
      setReason('');
      setRefundReference('');
      setRefundPaymentId('');
      setCashReturned(false);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not record refund.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3">
      <button type="button" className="btn-ghost text-sm" onClick={toggle} aria-expanded={open}>
        {open ? 'Hide payment history' : 'View payment history'}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border border-line p-3">
          {loading && <p className="text-sm text-muted">Loading…</p>}
          {!loading && payments.length === 0 && <p className="text-sm text-muted">No payment attempts recorded.</p>}
          <ul className="space-y-2">
            {payments.map((payment) => (
              <li key={payment.id} className="rounded-lg bg-champagne/40 p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{kes(payment.amount)}</span>
                  <span className="text-xs text-muted">Method: {payment.provider === 'cash' ? 'Cash' : payment.provider === 'mpesa' ? 'M-Pesa' : payment.provider === 'card' ? 'Card' : payment.provider.replace(/_/g, ' ')}</span>
                  <span className="capitalize">{payment.status}</span>
                </div>
                {payment.mpesa_receipt_number && <p className="mt-1 text-xs text-muted">Provider receipt: {payment.mpesa_receipt_number}</p>}
                {payment.receipt_number && <div className="mt-2 rounded-lg bg-card p-2 text-xs">
                  <p className="font-medium">Cash receipt: {payment.receipt_number}</p>
                  <p>Applied: {kes(payment.amount)}{payment.amount_received != null ? ` · Received: ${kes(payment.amount_received)}` : ''}{payment.change_due ? ` · Change: ${kes(payment.change_due)}` : ''}</p>
                  <Link className="mt-1 inline-block font-medium underline" href={`/app/${role}/receipts/${payment.id}`} target="_blank">View / print receipt</Link>
                </div>}
                {canReconcile && payment.provider === 'mpesa' && payment.status === 'pending' && <button type="button" className="mt-2 text-xs font-medium underline" disabled={loading} onClick={() => checkProviderStatus(payment.id)}>Check Safaricom status</button>}
                <p className="mt-1 text-xs text-muted">{new Date(payment.created_at).toLocaleString()}</p>
                {payment.refund_request_status === 'pending' && <p className="mt-2 text-xs font-medium text-muted">Cash refund awaiting admin approval. Do not hand cash back yet.</p>}
                {canRefund && payment.status === 'succeeded' && payment.refund_request_status !== 'pending' && (
                  <button type="button" className="mt-2 text-xs font-medium text-danger underline" onClick={() => setRefundPaymentId(payment.id)}>
                    {refundRole === 'manager' ? 'Record refund / request approval' : 'Record completed refund'}
                  </button>
                )}
                {refundPaymentId === payment.id && (
                  <form onSubmit={recordRefund} className="mt-3 space-y-2 border-t border-line pt-3">
                    <p className="text-xs text-muted">{payments.find((p) => p.id === payment.id)?.provider === 'cash'
                      ? 'Cash refunds are paid from the original branch drawer. Managers can refund within their configured limit; larger refunds go to the admin approval queue.'
                      : refundRole === 'manager' ? 'Refunds within your configured limit must be completed with the provider first and include its reference. If the amount is above your limit, leave the reference blank to request admin approval; do not initiate the external refund until approved.' : 'First complete the refund with Safaricom or the original payment provider. This form only records that completed refund.'}</p>
                    <input className="field" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Refund reason" minLength={5} maxLength={500} required />
                    {payment.provider !== 'cash' && <input className="field" value={refundReference} onChange={(event) => setRefundReference(event.target.value)} placeholder="External refund / reversal reference" minLength={3} maxLength={100} required={refundRole === 'admin'} />}
                    {payment.provider === 'cash' && <label className="flex items-start gap-2 text-xs text-muted">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={cashReturned} onChange={(e)=>setCashReturned(e.target.checked)} disabled={loading} />
                      I confirm the physical cash refund has been handed to the customer. If this exceeds the manager limit, leave unchecked and wait for admin approval.
                    </label>}
                    <div className="flex gap-2">
                      <button className="btn" type="submit" disabled={loading}>Record refund</button>
                      <button className="btn-ghost" type="button" onClick={() => { setRefundPaymentId(''); setCashReturned(false); setReason(''); setRefundReference(''); }}>Cancel</button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
        </div>
      )}
    </div>
  );
}
