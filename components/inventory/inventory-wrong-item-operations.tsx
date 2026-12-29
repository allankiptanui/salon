'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { InventoryTransferRead, InventoryTransferReadModel, InventoryWrongItemRead } from '@/lib/salon/inventory-transfers-read';

type VariantOption = { id: string; name: string; sku: string; trackingMode: string; unitLabel: string };
type Props = {
  branchId: string;
  transfer: InventoryTransferRead;
  model: InventoryTransferReadModel;
  variants: VariantOption[];
  userId: string;
  wrongItem?: InventoryWrongItemRead;
  receiptLine?: Record<string, unknown>;
};

type ApiResult = { error?: { message?: string } };

export function InventoryWrongItemOperations({
  branchId, transfer, model, variants, userId, wrongItem, receiptLine
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [returnTarget, setReturnTarget] = useState<'source_branch' | 'supplier'>('source_branch');
  const [supplierReference, setSupplierReference] = useState('');
  const [quarantineLocationId, setQuarantineLocationId] = useState('');
  const [transitLocationId, setTransitLocationId] = useState('');
  const [sourceQuarantineLocationId, setSourceQuarantineLocationId] = useState('');
  const operationKeys = useRef<Record<string, { fingerprint: string; key: string }>>({});

  const capabilities = new Set(model.capabilitiesByBranch[branchId] ?? []);
  const isDestination = branchId === transfer.destinationBranchId;
  const isSource = branchId === transfer.sourceBranchId;
  const quarantineLocations = model.locations.filter((location) =>
    location.branchId === branchId && location.locationType === 'quarantine');
  const quarantineAccounts = model.custodyAccounts.filter((account) =>
    account.branchId === branchId && account.locationId === quarantineLocationId && account.accountType === 'quarantine');
  const transitLocations = model.locations.filter((location) =>
    location.branchId === transfer.destinationBranchId && location.locationType !== 'quarantine');
  const transporters = (model.branchUsersByBranch[transfer.destinationBranchId] ?? [])
    .filter((person) => person.id !== wrongItem?.returnRequestedBy);
  const sourceQuarantineLocations = model.locations.filter((location) =>
    location.branchId === transfer.sourceBranchId && location.locationType === 'quarantine');
  const sourceQuarantineAccounts = model.custodyAccounts.filter((account) =>
    account.branchId === transfer.sourceBranchId && account.locationId === sourceQuarantineLocationId && account.accountType === 'quarantine');

  async function post(payload: Record<string, unknown>) {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/v1/salon/inventory/mutations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json() as ApiResult;
      if (!response.ok) {
        setNotice(result.error?.message ?? 'Wrong-item operation failed.');
        return false;
      }
      setNotice('Wrong-item operation recorded.');
      router.refresh();
      return true;
    } catch {
      setNotice('Could not reach the inventory service. Retry the same request safely.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function key(scope: string, payload: Record<string, unknown>) {
    const fingerprint = JSON.stringify(payload);
    const previous = operationKeys.current[scope];
    if (previous?.fingerprint === fingerprint) return previous.key;
    const value = `inv-wrong-item:${crypto.randomUUID()}`;
    operationKeys.current[scope] = { fingerprint, key: value };
    return value;
  }

  async function identify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receiptLine) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      operation: 'identify_transfer_wrong_item',
      transferId: transfer.id,
      receiptEventId: transfer.receiptEventId,
      lineNumber: Number(receiptLine.line_number),
      actualVariantId: String(form.get('actualVariantId') ?? ''),
      actualBatchId: String(form.get('actualBatchId') ?? '') || null,
      quarantineLocationId: String(form.get('quarantineLocationId') ?? ''),
      quarantineCustodyAccountId: String(form.get('quarantineCustodyAccountId') ?? ''),
      reason: String(form.get('reason') ?? '')
    };
    if (await post({ ...payload, idempotencyKey: key(`identify:${transfer.id}:${payload.lineNumber}`, payload) })) {
      delete operationKeys.current[`identify:${transfer.id}:${payload.lineNumber}`];
    }
  }

  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!wrongItem) return;
    const payload = {
      operation: 'submit_wrong_item_return',
      wrongItemEventId: wrongItem.id,
      returnTarget,
      ...(returnTarget === 'supplier' ? { supplierReference } : {}),
      reason: String(new FormData(event.currentTarget).get('reason') ?? '')
    };
    if (await post({ ...payload, idempotencyKey: key(`return:${wrongItem.id}`, payload) })) {
      delete operationKeys.current[`return:${wrongItem.id}`];
    }
  }

  async function reviewReturn(decision: 'approve' | 'reject', event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!wrongItem?.returnRequestEventId) return;
    const form = event ? new FormData(event.currentTarget) : null;
    const payload = {
      operation: 'review_dispatch_wrong_item_return',
      requestEventId: wrongItem.returnRequestEventId,
      decision,
      ...(decision === 'approve' ? {
        transitLocationId: String(form?.get('transitLocationId') ?? ''),
        transporterUserId: String(form?.get('transporterUserId') ?? '')
      } : {}),
      ...(decision === 'reject' ? { reason: String(form?.get('reason') ?? '') } : {})
    };
    await post(payload);
  }

  async function confirmReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!wrongItem?.returnRequestEventId) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      operation: 'confirm_wrong_item_return_receipt',
      requestEventId: wrongItem.returnRequestEventId,
      receiptReference: String(form.get('receiptReference') ?? ''),
      ...(wrongItem.returnTarget === 'source_branch' ? {
        sourceQuarantineLocationId: String(form.get('sourceQuarantineLocationId') ?? ''),
        sourceQuarantineCustodyAccountId: String(form.get('sourceQuarantineCustodyAccountId') ?? '')
      } : {}),
      reason: String(form.get('reason') ?? '')
    };
    await post(payload);
  }

  if (!isDestination && !isSource) return null;
  if (!wrongItem && (!isDestination || !receiptLine || Number(receiptLine.wrong_item_quantity ?? 0) <= 0)) return null;

  return (
    <section className="mt-3 rounded-lg border border-line p-3 space-y-3">
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {!wrongItem && receiptLine && isDestination && capabilities.has('receive_transfer')
        && capabilities.has('report_quality_issue') && (
        <form onSubmit={identify} className="space-y-2">
          <h5 className="font-semibold text-sm">Identify wrong item — line {String(receiptLine.line_number)}</h5>
          <p className="text-xs text-muted">The received wrong-item quantity is {String(receiptLine.wrong_item_quantity)}. Identify the actual variant and place it in quarantine before any return decision.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Actual variant
              <select required name="actualVariantId" className="field mt-1" defaultValue="">
                <option value="" disabled>Select actual variant</option>
                {variants.filter((variant) => variant.id !== transfer.requestLines.find((line) => line.lineNumber === Number(receiptLine.line_number))?.variantId)
                  .map((variant) => <option key={variant.id} value={variant.id}>{variant.name} · {variant.sku}</option>)}
              </select>
            </label>
            <label className="text-sm">Actual batch UUID (if batch-tracked)
              <input name="actualBatchId" className="field mt-1" />
            </label>
            <label className="text-sm">Quarantine location
              <select required name="quarantineLocationId" className="field mt-1" value={quarantineLocationId} onChange={(event) => setQuarantineLocationId(event.target.value)}>
                <option value="" disabled>Select quarantine location</option>
                {quarantineLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </label>
            <label className="text-sm">Quarantine custody account
              <select required name="quarantineCustodyAccountId" className="field mt-1" defaultValue="">
                <option value="" disabled>Select quarantine account</option>
                {quarantineAccounts.map((account) => <option key={account.id} value={account.id}>{account.id.slice(0, 8)}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm">Identification reason<input name="reason" required minLength={3} maxLength={1000} className="field mt-1" /></label>
          <button type="submit" className="btn" disabled={busy || !transfer.receiptEventId}>Identify and quarantine wrong item</button>
        </form>
      )}

      {wrongItem && (
        <>
          <div>
            <h5 className="font-semibold text-sm">Wrong item · {wrongItem.quantity} quarantined</h5>
            <p className="text-xs text-muted">Line {wrongItem.lineNumber} · Actual variant {wrongItem.actualVariantId} · {wrongItem.reason}</p>
            <p className="text-xs text-muted">Identification: recorded · Return: {wrongItem.returnReceivedBy ? 'received and closed' : wrongItem.returnDispatchedBy ? 'dispatched' : wrongItem.returnRejectedBy ? 'rejected' : wrongItem.returnRequestEventId ? 'awaiting review' : 'not requested'}</p>
          </div>

          {!wrongItem.returnRequestEventId && !wrongItem.returnRejectedBy && isDestination
            && capabilities.has('report_quality_issue') && (
            <form onSubmit={submitReturn} className="space-y-2 border-t border-line pt-3">
              <h6 className="font-medium text-sm">Request wrong-item return</h6>
              <label className="text-sm">Return target
                <select className="field mt-1" value={returnTarget} onChange={(event) => setReturnTarget(event.target.value as 'source_branch' | 'supplier')}>
                  <option value="source_branch">Return to source branch</option>
                  <option value="supplier">Return to supplier</option>
                </select>
              </label>
              {returnTarget === 'supplier' && <label className="block text-sm">Supplier reference<input value={supplierReference} onChange={(event) => setSupplierReference(event.target.value)} required maxLength={160} className="field mt-1" /></label>}
              <label className="block text-sm">Return reason<input name="reason" required minLength={3} maxLength={1000} className="field mt-1" /></label>
              <button type="submit" className="btn" disabled={busy}>Submit return request for independent review</button>
            </form>
          )}

          {wrongItem.returnRequestEventId && !wrongItem.returnDispatchedBy && !wrongItem.returnRejectedBy
            && isDestination && capabilities.has('approve_wrong_item_return')
            && userId !== wrongItem.returnRequestedBy && (
            <div className="space-y-2 border-t border-line pt-3">
              <h6 className="font-medium text-sm">Review and dispatch wrong-item return</h6>
              <p className="text-xs text-muted">The requester cannot review their own return. Approval limits are enforced by the database.</p>
              <form onSubmit={(event) => reviewReturn('approve', event)} className="space-y-2">
                <label className="block text-sm">Destination transit location
                  <select required name="transitLocationId" className="field mt-1" value={transitLocationId} onChange={(event) => setTransitLocationId(event.target.value)}>
                    <option value="" disabled>Select transit location</option>
                    {transitLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                  </select>
                </label>
                <label className="block text-sm">Named transporter
                  <select required name="transporterUserId" className="field mt-1" defaultValue="">
                    <option value="" disabled>Select transporter</option>
                    {transporters.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.role}</option>)}
                  </select>
                </label>
                <button type="submit" className="btn" disabled={busy || !transitLocationId || transporters.length === 0}>Approve and dispatch return</button>
              </form>
              <form onSubmit={(event) => reviewReturn('reject', event)} className="flex flex-wrap items-end gap-2">
                <label className="flex-1 text-sm">Rejection reason<input name="reason" required minLength={3} maxLength={1000} className="field mt-1" /></label>
                <button type="submit" className="btn-ghost" disabled={busy}>Reject return</button>
              </form>
            </div>
          )}

          {wrongItem.returnDispatchedBy && !wrongItem.returnReceivedBy
            && ((wrongItem.returnTarget === 'source_branch' && isSource
              && capabilities.has('receive_transfer') && capabilities.has('report_quality_issue'))
              || (wrongItem.returnTarget === 'supplier' && isDestination && capabilities.has('approve_wrong_item_return')))
            && userId !== wrongItem.returnRequestedBy && userId !== wrongItem.returnDispatchedBy && (
            <form onSubmit={confirmReceipt} className="space-y-2 border-t border-line pt-3">
              <h6 className="font-medium text-sm">Confirm independent physical return receipt</h6>
              <label className="block text-sm">Receipt / proof-of-delivery reference<input name="receiptReference" required minLength={1} maxLength={160} className="field mt-1" /></label>
              {wrongItem.returnTarget === 'source_branch' && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-sm">Source quarantine location
                    <select name="sourceQuarantineLocationId" required className="field mt-1" value={sourceQuarantineLocationId} onChange={(event) => setSourceQuarantineLocationId(event.target.value)}>
                      <option value="" disabled>Select quarantine location</option>
                      {sourceQuarantineLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm">Source quarantine custody account
                    <select name="sourceQuarantineCustodyAccountId" required className="field mt-1" defaultValue="">
                      <option value="" disabled>Select quarantine account</option>
                      {sourceQuarantineAccounts.map((account) => <option key={account.id} value={account.id}>{account.id.slice(0, 8)}</option>)}
                    </select>
                  </label>
                </div>
              )}
              <label className="block text-sm">Receipt note<input name="reason" maxLength={1000} className="field mt-1" /></label>
              <button type="submit" className="btn" disabled={busy || (wrongItem.returnTarget === 'source_branch' && (!sourceQuarantineLocationId || sourceQuarantineAccounts.length === 0))}>Confirm return receipt and close</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
