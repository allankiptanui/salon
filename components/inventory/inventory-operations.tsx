'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type VariantOption = { id: string; name: string; sku: string; trackingMode: string; unitLabel: string };
type LocationOption = { id: string; name: string; locationType: string };
type CustodyOption = { id: string; locationId: string; accountType: string };
type AdjustmentOption = {
  id: string; state: 'requested' | 'approved'; reason: string | null;
  requestedAt: string | null; requestedBy: string; canReview: boolean;
};

type Props = {
  branchId: string;
  variants: VariantOption[];
  locations: LocationOption[];
  custodyAccounts: CustodyOption[];
  canReceiveDelivery: boolean;
  canRequestAdjustment: boolean;
  canApproveAdjustment: boolean;
  adjustments: AdjustmentOption[];
  userId: string;
};

type MutationResponse = { data?: unknown; error?: { message?: string } };

export function InventoryOperations(props: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [receivingLocationId, setReceivingLocationId] = useState('');
  const [adjustmentLocationId, setAdjustmentLocationId] = useState('');
  const operationKeys = useRef<Record<string, { fingerprint: string; key: string }>>({});

  async function submit(payload: Record<string, unknown>) {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/v1/salon/inventory/mutations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json() as MutationResponse;
      if (!response.ok) {
        setNotice(result.error?.message ?? 'Inventory operation failed.');
        return false;
      }
      setNotice('Inventory operation recorded successfully.');
      router.refresh();
      return true;
    } catch {
      setNotice('Could not reach the inventory service. Retry safely; the operation key prevents duplicate posting.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function idempotencyKey(scope: string, payload: Record<string, unknown>) {
    const fingerprint = JSON.stringify(payload);
    const current = operationKeys.current[scope];
    if (current?.fingerprint === fingerprint) return current.key;
    const key = `inv:${crypto.randomUUID()}`;
    operationKeys.current[scope] = { fingerprint, key };
    return key;
  }

  async function receiveDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const variantId = String(form.get('variantId') ?? '');
    const variant = props.variants.find((item) => item.id === variantId);
    const batchCode = String(form.get('batchCode') ?? '').trim();
    if (variant?.trackingMode === 'batch' && !batchCode) {
      setNotice('This variant requires a batch/lot code.');
      return;
    }
    const line: Record<string, string> = {
      variantId,
      quantity: String(form.get('quantity') ?? ''),
      unitCostMinor: String(form.get('unitCostMinor') ?? '0')
    };
    if (batchCode) line.batchCode = batchCode;
    const expiresOn = String(form.get('expiresOn') ?? '');
    if (expiresOn) line.expiresOn = expiresOn;
    const payload = {
      operation: 'receive_delivery',
      branchId: props.branchId,
      receivingLocationId: String(form.get('locationId') ?? ''),
      receivingCustodyAccountId: String(form.get('custodyAccountId') ?? ''),
      supplierReference: String(form.get('supplierReference') ?? ''),
      reason: String(form.get('reason') ?? ''),
      lines: [line]
    };
    if (await submit({ ...payload, idempotencyKey: idempotencyKey('receive_delivery', payload) })) {
      delete operationKeys.current.receive_delivery;
      formElement.reset();
      setReceivingLocationId('');
    }
  }

  async function requestAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      operation: 'request_adjustment',
      branchId: props.branchId,
      reason: String(form.get('reason') ?? ''),
      lines: [{
        variantId: String(form.get('variantId') ?? ''),
        locationId: String(form.get('locationId') ?? ''),
        custodyAccountId: String(form.get('custodyAccountId') ?? ''),
        quantityBase: String(form.get('quantityBase') ?? ''),
        direction: String(form.get('direction') ?? '')
      }]
    };
    if (await submit({ ...payload, idempotencyKey: idempotencyKey('request_adjustment', payload) })) {
      delete operationKeys.current.request_adjustment;
      formElement.reset();
      setAdjustmentLocationId('');
    }
  }

  const receivingLocations = props.locations.filter((location) =>
    location.locationType === 'receiving' || location.locationType === 'stockroom');
  const receivingAccounts = props.custodyAccounts.filter((account) =>
    account.accountType === 'location' && account.locationId === receivingLocationId);
  const adjustmentAccounts = props.custodyAccounts.filter((account) =>
    (account.accountType === 'location' || account.accountType === 'staff')
      && account.locationId === adjustmentLocationId);
  const supportedVariants = props.variants.filter((variant) => variant.trackingMode !== 'serial');
  const pendingReviews = props.adjustments.filter((adjustment) => adjustment.state === 'requested').length;
  const approvedToPost = props.adjustments.filter((adjustment) => adjustment.state === 'approved').length;
  const receivingReady = supportedVariants.length > 0 && receivingLocations.length > 0
    && receivingLocations.some((location) => props.custodyAccounts.some((account) => account.locationId === location.id && account.accountType === 'location'));

  return (
    <section className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Stock control workflow</p>
        <h2 className="mt-1 text-xl font-semibold">Receiving and adjustments</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">Goods receipt posts stock and costing atomically. Adjustment requests remain pending until an independent reviewer approves them and a separate action posts the approved change. All mutations use the authorized inventory RPC path.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Variants available</p><p className="mt-2 text-2xl font-semibold tabular-nums">{supportedVariants.length}</p><p className="mt-1 text-[11px] text-muted">Serial-tracked excluded</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Receiving readiness</p><p className="mt-2 text-lg font-semibold">{receivingReady && props.canReceiveDelivery ? 'Ready to receive' : 'Setup required'}</p><p className="mt-1 text-[11px] text-muted">{receivingLocations.length} receiving / stockroom locations</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Awaiting review</p><p className="mt-2 text-2xl font-semibold tabular-nums">{pendingReviews}</p><p className="mt-1 text-[11px] text-muted">Adjustment requests</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Approved to post</p><p className="mt-2 text-2xl font-semibold tabular-nums">{approvedToPost}</p><p className="mt-1 text-[11px] text-muted">Separate posting action</p></article>
      </div>
      {notice && <p role="status" className="rounded-lg border border-line p-3 text-sm">{notice}</p>}

      {props.canReceiveDelivery && (
        <form onSubmit={receiveDelivery} className="card space-y-3 border-l-4 border-l-[#D8C49B] shadow-sm">
          <div>
            <h3 className="font-semibold">Receive supplier delivery</h3>
            <p className="text-xs text-muted">Receipt posting updates stock and costing atomically. It does not settle supplier invoices or payments.</p>
          </div>
          {supportedVariants.length === 0 || receivingLocations.length === 0 ? (
            <p className="text-sm text-muted">Receiving is not ready: an active variant, receiving/stockroom location and location custody account must be configured first.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Supplier reference<input required name="supplierReference" maxLength={160} className="field mt-1" placeholder="Invoice or delivery note number" /></label>
                <label className="text-sm">Receiving location<select required name="locationId" className="field mt-1" value={receivingLocationId} onChange={(event) => setReceivingLocationId(event.target.value)}><option value="" disabled>Select location</option>{receivingLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
                <label className="text-sm">Location custody account<select required name="custodyAccountId" className="field mt-1" defaultValue=""><option value="" disabled>Select account</option>{receivingAccounts.map((account) => <option key={account.id} value={account.id}>{account.accountType} · {account.id.slice(0, 8)}</option>)}</select></label>
                {receivingLocationId && receivingAccounts.length === 0 && <p className="text-xs text-muted sm:col-span-2">This location has no active location custody account. An authorized administrator must configure one before receipt.</p>}
                <label className="text-sm">Product variant<select required name="variantId" className="field mt-1" defaultValue=""><option value="" disabled>Select variant</option>{supportedVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name} · {variant.sku} ({variant.unitLabel})</option>)}</select></label>
                <label className="text-sm">Quantity (base units)<input required name="quantity" inputMode="decimal" pattern="(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?" className="field mt-1" placeholder="e.g. 12" /></label>
                <label className="text-sm">Unit cost per base unit (minor currency units)<input required name="unitCostMinor" inputMode="numeric" pattern="[0-9]{1,15}" defaultValue="0" className="field mt-1" /></label>
                <label className="text-sm">Batch / lot code (required for batch-tracked variants)<input name="batchCode" maxLength={120} className="field mt-1" /></label>
                <label className="text-sm">Expiry date<input name="expiresOn" type="date" className="field mt-1" /></label>
              </div>
              <label className="block text-sm">Reason<textarea required name="reason" minLength={3} maxLength={1000} className="field mt-1" rows={2} placeholder="Record why this delivery is being received." /></label>
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Receive delivery'}</button>
            </>
          )}
        </form>
      )}

      {props.canRequestAdjustment && (
        <form onSubmit={requestAdjustment} className="card space-y-3 border-l-4 border-l-[#D8C49B] shadow-sm">
          <div>
            <h3 className="font-semibold">Request stock adjustment</h3>
            <p className="text-xs text-muted">A request does not change stock. An authorized reviewer must approve it, then a separate posting RPC applies the adjustment.</p>
          </div>
          {supportedVariants.length === 0 || props.locations.length === 0 ? (
            <p className="text-sm text-muted">Adjustment requests require an active variant, location and custody account.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Product variant<select required name="variantId" className="field mt-1" defaultValue=""><option value="" disabled>Select variant</option>{supportedVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name} · {variant.sku}</option>)}</select></label>
                <label className="text-sm">Location<select required name="locationId" className="field mt-1" value={adjustmentLocationId} onChange={(event) => setAdjustmentLocationId(event.target.value)}><option value="" disabled>Select location</option>{props.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
                <label className="text-sm">Custody account<select required name="custodyAccountId" className="field mt-1" defaultValue=""><option value="" disabled>Select account</option>{adjustmentAccounts.map((account) => <option key={account.id} value={account.id}>{account.accountType} · {account.id.slice(0, 8)}</option>)}</select></label>
                {adjustmentLocationId && adjustmentAccounts.length === 0 && <p className="text-xs text-muted sm:col-span-2">This location has no active location/staff custody account. An authorized administrator must configure one before requesting an adjustment.</p>}
                <label className="text-sm">Quantity in base units<input required name="quantityBase" inputMode="decimal" pattern="(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?" className="field mt-1" /></label>
                <label className="text-sm">Adjustment direction<select required name="direction" className="field mt-1"><option value="decrease">Decrease (stock correction)</option><option value="increase">Increase (stock correction)</option></select></label>
              </div>
              <label className="block text-sm">Reason<textarea required name="reason" minLength={3} maxLength={1000} className="field mt-1" rows={2} /></label>
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit adjustment request'}</button>
            </>
          )}
        </form>
      )}

      {props.canApproveAdjustment && (
        <div className="card space-y-3 border-l-4 border-l-[#3E7770] shadow-sm">
          <div>
            <h3 className="font-semibold">Adjustment approval and posting</h3>
            <p className="text-xs text-muted">The database enforces separate review and posting, rejects self-approval and applies owner-controlled manager approval limits.</p>
          </div>
          {props.adjustments.length === 0 ? <p className="text-sm text-muted">There are no pending or approved adjustments for this branch.</p> : props.adjustments.map((adjustment) => {
            const isRequester = adjustment.requestedBy === props.userId;
            return (
              <div key={adjustment.id} className="rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{adjustment.reason ?? 'Stock adjustment'}</p>
                    <p className="text-xs text-muted">{adjustment.id} · {adjustment.state === 'requested' ? 'Awaiting review' : 'Approved · awaiting posting'} · {adjustment.requestedAt ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(adjustment.requestedAt)) : 'Date unavailable'}</p>
                  </div>
                  {adjustment.state === 'requested' ? (
                    <div className="flex flex-wrap gap-2">
                      <input aria-label="Review reason" className="field min-w-40" value={reviewReasons[adjustment.id] ?? ''} onChange={(event) => setReviewReasons((current) => ({ ...current, [adjustment.id]: event.target.value }))} placeholder={isRequester ? 'Self-review prohibited' : 'Optional review reason'} disabled={isRequester} />
                      <button type="button" className="btn" disabled={busy || isRequester || !adjustment.canReview} onClick={() => submit({ operation: 'review_adjustment', movementId: adjustment.id, decision: 'approve', reason: reviewReasons[adjustment.id] })}>Approve</button>
                      <button type="button" className="btn-ghost" disabled={busy || isRequester || !adjustment.canReview || (reviewReasons[adjustment.id] ?? '').trim().length < 3} onClick={() => submit({ operation: 'review_adjustment', movementId: adjustment.id, decision: 'reject', reason: reviewReasons[adjustment.id] })}>Reject</button>
                    </div>
                  ) : (
                    <button type="button" className="btn" disabled={busy || isRequester} onClick={() => submit({ operation: 'post_adjustment', movementId: adjustment.id })}>Post approved adjustment</button>
                  )}
                </div>
                {isRequester && <p className="mt-2 text-xs text-muted">You submitted this request; a different authorized person must review and post it.</p>}
                {!isRequester && adjustment.state === 'requested' && !adjustment.canReview && <p className="mt-2 text-xs text-muted">The current approval policy requires an owner or a manager with an explicitly delegated approval limit.</p>}
              </div>
            );
          })}
        </div>
      )}

      {!props.canReceiveDelivery && !props.canRequestAdjustment && !props.canApproveAdjustment && (
        <p className="text-sm text-muted">Your current inventory policy does not grant stock-changing or approval operations for this branch.</p>
      )}
    </section>
  );
}
