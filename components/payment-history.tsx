'use client';

import { useState, type FormEvent } from 'react';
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
};

export function PaymentHistory({ appointmentId, canRefund = false, canReconcile = false, refundRole = 'admin' }: { appointmentId: string; canRefund?: boolean; canReconcile?: boolean; refundRole?: 'admin' | 'manager' }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [reason, setReason] = useState('');
  const [refundReference, setRefundReference] = useState('');
  const [refundPaymentId, setRefundPaymentId] = useState('');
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
      const response = await fetch(`/api/v1/salon/payments/${refundPaymentId}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, refundReference })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Could not record refund.');
      setMessage(body.data?.requestSubmitted ? 'This refund is above your manager limit. A request has been sent to the admin team. Do not initiate the external refund until it is approved.' : 'Refund recorded in the payment ledger.');
      setReason('');
      setRefundReference('');
      setRefundPaymentId('');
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
                  <span className="text-xs text-muted">Paid via {payment.provider === 'cash' ? 'Cash' : payment.provider === 'mpesa' ? 'M-Pesa' : payment.provider === 'card' ? 'Card' : payment.provider.replace(/_/g, ' ')}</span>
                  <span className="capitalize">{payment.status}</span>
                </div>
                {payment.mpesa_receipt_number && <p className="mt-1 text-xs text-muted">Receipt: {payment.mpesa_receipt_number}</p>}
                {canReconcile && payment.provider === 'mpesa' && payment.status === 'pending' && <button type="button" className="mt-2 text-xs font-medium underline" disabled={loading} onClick={() => checkProviderStatus(payment.id)}>Check Safaricom status</button>}
                <p className="mt-1 text-xs text-muted">{new Date(payment.created_at).toLocaleString()}</p>
                {canRefund && payment.status === 'succeeded' && (
                  <button type="button" className="mt-2 text-xs font-medium text-danger underline" onClick={() => setRefundPaymentId(payment.id)}>
                    {refundRole === 'manager' ? 'Record refund / request approval' : 'Record completed refund'}
                  </button>
                )}
                {refundPaymentId === payment.id && (
                  <form onSubmit={recordRefund} className="mt-3 space-y-2 border-t border-line pt-3">
                    <p className="text-xs text-muted">{refundRole === 'manager' ? 'Refunds within your configured limit must be completed with the provider first and include its reference. If the amount is above your limit, leave the reference blank to request admin approval; do not initiate the external refund until approved.' : 'First complete the refund with Safaricom or the original payment provider. This form only records that completed refund.'}</p>
                    <input className="field" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Refund reason" minLength={5} maxLength={500} required />
                    <input className="field" value={refundReference} onChange={(event) => setRefundReference(event.target.value)} placeholder="External refund / reversal reference" minLength={3} maxLength={100} required={refundRole === 'admin'} />
                    <div className="flex gap-2">
                      <button className="btn" type="submit" disabled={loading}>Record refund</button>
                      <button className="btn-ghost" type="button" onClick={() => setRefundPaymentId('')}>Cancel</button>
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
