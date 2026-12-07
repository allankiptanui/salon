'use client';

import { kes } from '@/lib/salon/format';

export function CustomerDeposit({
  price,
  paymentStatus,
  depositPercent = 30
}: {
  price: number;
  paymentStatus: string;
  depositPercent?: number;
}) {
  const requiredDeposit = Math.round((price * depositPercent) / 100);
  const remainingAfterDeposit = Math.max(0, price - requiredDeposit);

  if (paymentStatus === 'deposit_paid') {
    return (
      <div role="status" className="mt-3 rounded-xl bg-ok/10 px-3 py-3 text-sm text-ok">
        <p className="font-medium">Required deposit received.</p>
        <p className="mt-1">The remaining service balance will be confirmed against the recorded payment at reception.</p>
      </div>
    );
  }

  if (paymentStatus === 'paid') {
    return <p role="status" className="mt-3 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">Payment completed.</p>;
  }

  if (paymentStatus === 'refunded') {
    return <p role="status" className="mt-3 rounded-xl bg-champagne px-3 py-2 text-sm text-muted">This appointment payment was refunded. Please contact the salon if you need assistance.</p>;
  }

  if (paymentStatus === 'partial') {
    return (
      <div role="status" className="mt-3 rounded-xl border border-line bg-card p-4 text-sm">
        <p className="font-medium">Partial deposit recorded</p>
        <p className="mt-1 text-muted">Your booking is still awaiting the required deposit. Please speak to reception to confirm the amount remaining. The appointment is not confirmed until the deposit requirement is met.</p>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-line bg-card p-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">Deposit required to secure your booking</h3>
          <p className="mt-1 text-sm text-muted">M-Pesa is temporarily unavailable while the payment integration is being completed.</p>
        </div>
        <span className="text-sm font-semibold text-brand">{kes(requiredDeposit)}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div><dt className="text-muted">Service total</dt><dd className="font-medium">{kes(price)}</dd></div>
        <div><dt className="text-muted">Deposit ({depositPercent}%)</dt><dd className="font-medium">{kes(requiredDeposit)}</dd></div>
        <div className="col-span-2 border-t border-line pt-2"><dt className="text-muted">Balance after required deposit</dt><dd className="font-medium">{kes(remainingAfterDeposit)}</dd></div>
      </dl>
      <div className="mt-3 rounded-xl bg-champagne/60 p-3 text-sm">
        <p className="font-medium">How to pay</p>
        <p className="mt-1 text-muted">Visit or contact salon reception to pay the deposit in cash and request a receipt. Partial payments are recorded, but the booking remains awaiting deposit until the required amount is received.</p>
      </div>
      <p className="mt-3 text-xs text-muted">Your appointment is not confirmed until reception records the required deposit. If this booking has a temporary slot hold, complete the payment arrangement before that hold expires.</p>
    </div>
  );
}
