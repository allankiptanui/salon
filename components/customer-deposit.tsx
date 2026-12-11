'use client';

import { kes } from '@/lib/salon/format';
import { customerDepositMethodLabel } from '@/lib/salon/payment-availability';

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
        <p className="mt-1 text-muted">Pay through {customerDepositMethodLabel().toLowerCase()} and request a receipt. Partial payments remain recorded, but the booking stays awaiting deposit until the required amount is received.</p>
      </div>
      <p className="mt-3 text-xs text-muted">Your appointment is not confirmed until reception records the required deposit. If payment history shows an older pending M-Pesa attempt, do not pay again until a manager reconciles it. If this booking has a temporary slot hold, complete the payment arrangement before that hold expires.</p>
    </div>
  );
}
