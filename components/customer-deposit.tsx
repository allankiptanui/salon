'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { kes } from '@/lib/salon/format';

type PaymentStatus = 'initiating' | 'pending' | 'succeeded' | 'failed';

type PaymentRecord = {
  id: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  mpesa_receipt_number: string | null;
  provider?: string;
};

export function CustomerDeposit({
  appointmentId,
  price,
  paymentStatus,
  depositPercent = 30,
  phone = ''
}: {
  appointmentId: string;
  price: number;
  paymentStatus: string;
  depositPercent?: number;
  phone?: string;
}) {
  const router = useRouter();
  const [mobile, setMobile] = useState(phone);
  const [status, setStatus] = useState<PaymentStatus | 'idle'>('idle');
  const [amount, setAmount] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef('');

  useEffect(() => {
    let alive = true;
    fetch(`/api/v1/salon/appointments/${appointmentId}/payments/mpesa`, { cache: 'no-store' })
      .then((response) => response.json())
      .then((body) => {
        if (!alive || !Array.isArray(body.data) || body.data.length === 0) return;
        const latest = body.data[0] as PaymentRecord;
        setStatus(latest.status);
        setAmount(latest.amount);
        setReceipt(latest.mpesa_receipt_number);
        setPaymentMethod(latest.provider ?? null);
        setPaymentMethod(latest.provider ?? null);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [appointmentId]);

  useEffect(() => {
    if (status !== 'pending' && status !== 'initiating') return;
    let alive = true;
    const poll = async () => {
      try {
        const response = await fetch(`/api/v1/salon/appointments/${appointmentId}/payments/mpesa`, { cache: 'no-store' });
        const body = await response.json();
        const latest = Array.isArray(body.data) ? body.data[0] as PaymentRecord | undefined : undefined;
        if (!alive || !latest) return;
        setStatus(latest.status);
        setAmount(latest.amount);
        setReceipt(latest.mpesa_receipt_number);
        if (latest.status === 'succeeded') {
          setMessage('Your deposit has been received. Your appointment is confirmed.');
          router.refresh();
        } else if (latest.status === 'failed') {
          setMessage('The payment was not completed. You can try again.');
        }
      } catch {
        // A temporary network error must not turn a pending payment into a failure.
      }
    };
    const timer = window.setInterval(poll, 4000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [appointmentId, router, status]);

  async function startPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mobile.trim()) {
      setMessage('Enter the mobile number to receive the M-Pesa prompt.');
      return;
    }
    setBusy(true);
    setMessage('');
    if (!key.current) key.current = crypto.randomUUID();
    try {
      const response = await fetch(`/api/v1/salon/appointments/${appointmentId}/payments/mpesa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify({ phone: mobile.trim() })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = body.error?.code;
        setMessage(body.error?.message ?? 'Could not start M-Pesa. Please try again.');
        if (code === 'payment_in_progress') {
          setStatus('pending');
        } else if (code === 'payment_retry_required' || code === 'mpesa_unavailable' || code === 'idempotency_key_conflict') {
          setStatus('failed');
          key.current = '';
        }
        return;
      }
      const payment = body.data;
      if (payment?.amount) setAmount(payment.amount);
      setStatus(payment?.status === 'succeeded' ? 'succeeded' : 'pending');
      setMessage('M-Pesa prompt sent. Check your phone and enter your PIN to approve the deposit.');
    } catch {
      setMessage('Network error. Retry using the same request so an already-sent STK prompt is not duplicated.');
    } finally {
      setBusy(false);
    }
  }

  if (paymentStatus === 'deposit_paid' || status === 'succeeded') {
    const balance = amount === null ? null : Math.max(0, price - amount);
    return <p className="mt-3 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">Deposit received{paymentMethod ? ` via ${paymentMethod === 'cash' ? 'cash' : paymentMethod === 'mpesa' ? 'M-Pesa' : paymentMethod === 'card' ? 'card' : paymentMethod}` : ''}. {balance === null ? 'The remaining balance is payable at the salon.' : `The remaining balance of ${kes(balance)} is payable at the salon.`}</p>;
  }
  if (paymentStatus === 'paid') {
    return <p className="mt-3 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">Payment completed{paymentMethod ? ` · recorded via ${paymentMethod === 'cash' ? 'cash' : paymentMethod === 'mpesa' ? 'M-Pesa' : paymentMethod === 'card' ? 'card' : paymentMethod}` : ''}.</p>;
  }
  if (paymentStatus === 'refunded') {
    return <p className="mt-3 rounded-xl bg-champagne px-3 py-2 text-sm text-muted">This appointment payment was refunded. Please contact the salon if you need assistance.</p>;
  }

  return (
    <form onSubmit={startPayment} className="mt-3 rounded-2xl border border-line bg-card p-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">Secure your booking with M-Pesa</h3>
          <p className="mt-1 text-sm text-muted">A {depositPercent}% deposit is required. The remaining balance is payable at the salon.</p>
        </div>
        {amount !== null && <span className="text-sm font-semibold text-brand">{kes(amount)}</span>}
      </div>
      <label className="label mt-3 block" htmlFor={`mpesa-phone-${appointmentId}`}>M-Pesa phone number</label>
      <input
        id={`mpesa-phone-${appointmentId}`}
        className="field"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="07XXXXXXXX"
        value={mobile}
        onChange={(event) => setMobile(event.target.value)}
        maxLength={20}
        required
        disabled={busy || status === 'pending' || status === 'initiating'}
      />
      <button type="submit" className="btn mt-3 w-full" disabled={busy || status === 'pending' || status === 'initiating'}>
        {busy ? 'Sending prompt…' : status === 'pending' || status === 'initiating' ? 'Waiting for M-Pesa confirmation…' : `Pay ${depositPercent}% deposit with M-Pesa`}
      </button>
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </form>
  );
}
