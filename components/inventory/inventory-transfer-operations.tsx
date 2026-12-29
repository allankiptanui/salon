'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { InventoryTransferReadModel, InventoryTransferRead } from '@/lib/salon/inventory-transfers-read';
import { InventoryWrongItemOperations } from '@/components/inventory/inventory-wrong-item-operations';

type VariantOption = { id: string; name: string; sku: string; trackingMode: string; unitLabel: string };
type Props = {
  branchId: string;
  variants: VariantOption[];
  model: InventoryTransferReadModel;
  userId: string;
};

type MutationResponse = { data?: unknown; error?: { message?: string } };
type FormDataLike = FormData;
type TransferRequestLineDraft = {
  id: string;
  variantId: string;
  quantityBase: string;
  batchId: string;
  sourceLocationId: string;
  sourceCustodyAccountId: string;
  destinationLocationId: string;
  destinationCustodyAccountId: string;
};

function emptyTransferLine(id: string): TransferRequestLineDraft {
  return {
    id, variantId: '', quantityBase: '', batchId: '',
    sourceLocationId: '', sourceCustodyAccountId: '',
    destinationLocationId: '', destinationCustodyAccountId: ''
  };
}

function quantity(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function transferStateLabel(state: string) {
  return state.replace(/_/g, ' ');
}

function transferStateTone(state: string) {
  if (state === 'requested' || state === 'reconciling') return 'border-warning/25 bg-warning/10 text-warning';
  if (state === 'approved' || state === 'dispatched' || state === 'partially_received') return 'border-brand/25 bg-brand/10 text-brand';
  if (state === 'received' || state === 'reconciled') return 'border-ok/25 bg-ok/10 text-ok';
  return 'border-line bg-canvas text-muted';
}

export function InventoryTransferOperations({ branchId, variants, model, userId }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [transitLocationId, setTransitLocationId] = useState('');
  const [transitCustodyAccountId, setTransitCustodyAccountId] = useState('');
  const [requestLines, setRequestLines] = useState<TransferRequestLineDraft[]>([emptyTransferLine('line-1')]);
  const [receivingLocationByTransfer, setReceivingLocationByTransfer] = useState<Record<string, string>>({});
  const [quarantineLocationByTransfer, setQuarantineLocationByTransfer] = useState<Record<string, string>>({});
  const operationKeys = useRef<Record<string, { fingerprint: string; key: string }>>({});

  const branchCapabilities = new Set(model.capabilitiesByBranch[branchId] ?? []);
  const destinationBranches = model.branches.filter((branch) =>
    branch.id !== branchId && (model.capabilitiesByBranch[branch.id] ?? []).includes('receive_transfer'));
  const sourceLocations = model.locations.filter((location) => location.branchId === branchId);
  const transitLocations = sourceLocations.filter((location) => model.custodyAccounts.some((account) =>
    account.locationId === location.id && account.accountType === 'in_transit' && !!account.custodianUserId && !!account.externalReference));
  const transitAccounts = model.custodyAccounts.filter((account) =>
    account.branchId === branchId && account.locationId === transitLocationId
      && account.accountType === 'in_transit' && !!account.custodianUserId && !!account.externalReference);
  const hasTransitCustodyAccount = model.custodyAccounts.some((account) =>
    account.branchId === branchId && transitLocations.some((location) => location.id === account.locationId)
      && account.accountType === 'in_transit' && !!account.custodianUserId && !!account.externalReference);
  const usableVariants = variants.filter((variant) => variant.trackingMode !== 'serial');
  const awaitingApproval = model.transfers.filter((transfer) => transfer.state === 'requested').length;
  const inTransitOrPartial = model.transfers.filter((transfer) => ['dispatched', 'partially_received'].includes(transfer.state)).length;
  const awaitingReconciliation = model.transfers.filter((transfer) => transfer.state === 'reconciling').length;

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
        setNotice(result.error?.message ?? 'Transfer operation failed.');
        return false;
      }
      setNotice('Transfer operation recorded successfully.');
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
    const key = `inv-transfer:${crypto.randomUUID()}`;
    operationKeys.current[scope] = { fingerprint, key };
    return key;
  }

  async function requestTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      operation: 'request_transfer',
      sourceBranchId: branchId,
      destinationBranchId: String(form.get('destinationBranchId') ?? ''),
      transitLocationId: String(form.get('transitLocationId') ?? ''),
      transitCustodyAccountId: String(form.get('transitCustodyAccountId') ?? ''),
      reason: String(form.get('reason') ?? ''),
      lines: requestLines.map((line) => ({
        variantId: line.variantId,
        quantityBase: line.quantityBase,
        sourceLocationId: line.sourceLocationId,
        sourceCustodyAccountId: line.sourceCustodyAccountId,
        destinationLocationId: line.destinationLocationId,
        destinationCustodyAccountId: line.destinationCustodyAccountId,
        ...(line.batchId ? { batchId: line.batchId } : {})
      }))
    };
    if (await submit({ ...payload, idempotencyKey: idempotencyKey('request', payload) })) {
      delete operationKeys.current.request;
      formElement.reset();
      setDestinationBranchId('');
      setTransitLocationId('');
      setTransitCustodyAccountId('');
      setRequestLines([emptyTransferLine('line-1')]);
    }
  }

  async function receiveTransfer(transfer: InventoryTransferRead, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form: FormDataLike = new FormData(formElement);
    const lines = transfer.requestLines.map((line) => {
      const acceptedQuantity = String(form.get(`accepted_${line.lineNumber}`) ?? '0');
      const damagedQuantity = String(form.get(`damaged_${line.lineNumber}`) ?? '0');
      const expiredQuantity = String(form.get(`expired_${line.lineNumber}`) ?? '0');
      const recalledQuantity = String(form.get(`recalled_${line.lineNumber}`) ?? '0');
      const wrongItemQuantity = String(form.get(`wrong_${line.lineNumber}`) ?? '0');
      const discrepancyReason = String(form.get(`reason_${line.lineNumber}`) ?? '').trim();
      const wrongItemDescription = String(form.get(`description_${line.lineNumber}`) ?? '').trim();
      return {
        lineNumber: line.lineNumber, acceptedQuantity, damagedQuantity, expiredQuantity,
        recalledQuantity, wrongItemQuantity,
        ...(discrepancyReason ? { discrepancyReason } : {}),
        ...(wrongItemDescription ? { wrongItemDescription } : {})
      };
    }).filter((line) => [line.acceptedQuantity, line.damagedQuantity, line.expiredQuantity,
      line.recalledQuantity, line.wrongItemQuantity].some((value) => quantity(value) > 0));
    const payload = {
      operation: 'receive_transfer',
      movementId: transfer.id,
      receivingLocationId: String(form.get('receivingLocationId') ?? ''),
      receivingCustodyAccountId: String(form.get('receivingCustodyAccountId') ?? ''),
      quarantineLocationId: String(form.get('quarantineLocationId') ?? '') || null,
      quarantineCustodyAccountId: String(form.get('quarantineCustodyAccountId') ?? '') || null,
      lines
    };
    if (await submit({ ...payload, idempotencyKey: idempotencyKey(`receive:${transfer.id}`, payload) })) {
      delete operationKeys.current[`receive:${transfer.id}`];
      formElement.reset();
    }
  }

  async function submitReconciliation(transfer: InventoryTransferRead, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const receiptByLine = new Map(transfer.receiptLines.map((line) => [Number(line.line_number), line]));
    const lines = transfer.requestLines.map((requested) => {
      const receipt = receiptByLine.get(requested.lineNumber);
      const received = quantity(receipt?.accepted_quantity) + quantity(receipt?.damaged_quantity)
        + quantity(receipt?.expired_quantity) + quantity(receipt?.recalled_quantity);
      const shortage = Math.max(0, Number(requested.quantityBase) - received);
      const amount = String(form.get(`shortage_${requested.lineNumber}`) ?? shortage.toString());
      const reason = String(form.get(`reason_${requested.lineNumber}`) ?? '').trim();
      return shortage > 0 ? { lineNumber: requested.lineNumber, shortageWriteoffQuantity: amount, reason } : null;
    }).filter((line): line is NonNullable<typeof line> => line !== null);
    const payload = {
      operation: 'submit_transfer_reconciliation',
      movementId: transfer.id,
      reason: String(form.get('overallReason') ?? ''),
      lines
    };
    if (await submit({ ...payload, idempotencyKey: idempotencyKey(`reconcile:${transfer.id}`, payload) })) {
      delete operationKeys.current[`reconcile:${transfer.id}`];
    }
  }

  async function approve(transfer: InventoryTransferRead, side: 'source' | 'destination', decision: 'approve' | 'reject', reason?: string) {
    await submit({
      operation: 'approve_transfer', movementId: transfer.id,
      branchSide: side, decision, ...(reason ? { reason } : {})
    });
  }

  async function approveReconciliation(transfer: InventoryTransferRead, side: 'source' | 'destination', decision: 'approve' | 'reject', reason?: string) {
    await submit({
      operation: 'approve_transfer_reconciliation', movementId: transfer.id,
      branchSide: side, decision, ...(reason ? { reason } : {})
    });
  }

  async function dispatch(transfer: InventoryTransferRead) {
    await submit({ operation: 'dispatch_transfer', movementId: transfer.id });
  }

  const currentSide = (transfer: InventoryTransferRead) =>
    transfer.sourceBranchId === branchId ? 'source' as const
      : transfer.destinationBranchId === branchId ? 'destination' as const : null;
  const canSubmitReconciliation = (transfer: InventoryTransferRead) =>
    (model.capabilitiesByBranch[transfer.sourceBranchId] ?? []).includes('approve_transfer')
    && (model.capabilitiesByBranch[transfer.destinationBranchId] ?? []).includes('approve_transfer')
    && userId !== transfer.requestedBy && userId !== transfer.dispatchedBy && userId !== transfer.receiptRecordedBy;
  const receivingLocations = model.locations.filter((location) =>
    location.branchId === branchId && (location.locationType === 'receiving' || location.locationType === 'stockroom'));
  const quarantineLocations = model.locations.filter((location) =>
    location.branchId === branchId && location.locationType === 'quarantine');

  return (
    <section className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Branch movement workflow</p>
        <h2 className="mt-1 text-xl font-semibold">Inter-branch transfers</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">Both branches approve before dispatch. A named custodian carries the in-transit stock; the destination records accepted and exception quantities, and any shortage follows a separate two-branch review.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Transfers loaded</p><p className="mt-2 text-2xl font-semibold tabular-nums">{model.transfers.length}</p><p className="mt-1 text-[11px] text-muted">Involving assigned branches</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Awaiting approval</p><p className="mt-2 text-2xl font-semibold tabular-nums">{awaitingApproval}</p><p className="mt-1 text-[11px] text-muted">Both sides must review</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">In transit / partial</p><p className="mt-2 text-2xl font-semibold tabular-nums">{inTransitOrPartial}</p><p className="mt-1 text-[11px] text-muted">Destination receipt pending or partial</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Reconciling</p><p className="mt-2 text-2xl font-semibold tabular-nums">{awaitingReconciliation}</p><p className="mt-1 text-[11px] text-muted">Separate branch review</p></article>
      </div>
      {notice && <p role="status" className="rounded-lg border border-line p-3 text-sm">{notice}</p>}

      {branchCapabilities.has('request_transfer') && (
        <form onSubmit={requestTransfer} className="card space-y-3 border-l-4 border-l-[#D8C49B] shadow-sm">
          <div>
            <h3 className="font-semibold">Request stock transfer from this branch</h3>
            <p className="text-xs text-muted">The source and destination branches must both be in your assigned branch scope. Both sides must approve before dispatch.</p>
          </div>
          {usableVariants.length === 0 || destinationBranches.length === 0 || transitLocations.length === 0 || !hasTransitCustodyAccount ? (
            <p className="text-sm text-muted">Transfer requests are unavailable until an active non-serial variant, an assigned destination branch, and a named in-transit custodian/location are configured.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Destination branch
                  <select required name="destinationBranchId" className="field mt-1" value={destinationBranchId} onChange={(event) => {
                    setDestinationBranchId(event.target.value);
                    setRequestLines((current) => current.map((line) => ({ ...line, destinationLocationId: '', destinationCustodyAccountId: '' })));
                  }}>
                    <option value="" disabled>Select destination</option>
                    {destinationBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </select>
                </label>
                <label className="text-sm">Transit location
                  <select required name="transitLocationId" className="field mt-1" value={transitLocationId} onChange={(event) => {
                    setTransitLocationId(event.target.value);
                    setTransitCustodyAccountId('');
                  }}>
                    <option value="" disabled>Select transit location</option>
                    {transitLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                  </select>
                </label>
                <label className="text-sm">Named transit custodian account
                  <select required name="transitCustodyAccountId" className="field mt-1" value={transitCustodyAccountId} onChange={(event) => setTransitCustodyAccountId(event.target.value)}>
                    <option value="" disabled>Select in-transit account</option>
                    {transitAccounts.map((account) => <option key={account.id} value={account.id}>Named custodian · {account.externalReference} · {account.id.slice(0, 8)}</option>)}
                  </select>
                </label>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-medium text-sm">Transfer lines</h4>
                  <button type="button" className="btn-ghost" disabled={busy || requestLines.length >= 100}
                    onClick={() => setRequestLines((current) => [...current, emptyTransferLine(crypto.randomUUID())])}>
                    Add line
                  </button>
                </div>
                {requestLines.map((line, index) => {
                  const selectedVariant = usableVariants.find((variant) => variant.id === line.variantId);
                  const sourceCustody = model.custodyAccounts.filter((account) =>
                    account.branchId === branchId && account.locationId === line.sourceLocationId
                      && ['location', 'staff'].includes(account.accountType));
                  const destinationCustody = model.custodyAccounts.filter((account) =>
                    account.branchId === destinationBranchId && account.locationId === line.destinationLocationId
                      && ['location', 'staff'].includes(account.accountType));
                  return (
                    <div key={line.id} className="rounded-lg border border-line p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">Line {index + 1}</span>
                        {requestLines.length > 1 && <button type="button" className="btn-ghost" disabled={busy}
                          onClick={() => setRequestLines((current) => current.filter((item) => item.id !== line.id))}>Remove</button>}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm">Product variant
                          <select required className="field mt-1" value={line.variantId}
                            onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, variantId: event.target.value, batchId: '' } : item))}>
                            <option value="" disabled>Select variant</option>
                            {usableVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name} · {variant.sku} ({variant.unitLabel})</option>)}
                          </select>
                        </label>
                        <label className="text-sm">Quantity in base units
                          <input required className="field mt-1" inputMode="decimal" pattern="(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?"
                            value={line.quantityBase} onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, quantityBase: event.target.value } : item))} />
                        </label>
                        <label className="text-sm">Batch ID {selectedVariant?.trackingMode === 'batch' ? '(required)' : '(if applicable)'}
                          <input className="field mt-1" value={line.batchId} required={selectedVariant?.trackingMode === 'batch'}
                            placeholder="Batch UUID" onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, batchId: event.target.value } : item))} />
                        </label>
                        <label className="text-sm">Source location
                          <select required className="field mt-1" value={line.sourceLocationId}
                            onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, sourceLocationId: event.target.value, sourceCustodyAccountId: '' } : item))}>
                            <option value="" disabled>Select source location</option>
                            {sourceLocations.filter((location) => location.locationType !== 'quarantine').map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                          </select>
                        </label>
                        <label className="text-sm">Source custody account
                          <select required className="field mt-1" value={line.sourceCustodyAccountId}
                            onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, sourceCustodyAccountId: event.target.value } : item))}>
                            <option value="" disabled>Select source custody</option>
                            {sourceCustody.map((account) => <option key={account.id} value={account.id}>{account.accountType} · {account.id.slice(0, 8)}</option>)}
                          </select>
                        </label>
                        <label className="text-sm">Destination location
                          <select required className="field mt-1" value={line.destinationLocationId}
                            onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, destinationLocationId: event.target.value, destinationCustodyAccountId: '' } : item))}>
                            <option value="" disabled>Select destination location</option>
                            {model.locations.filter((location) => location.branchId === destinationBranchId && location.locationType !== 'quarantine').map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                          </select>
                        </label>
                        <label className="text-sm">Destination custody account
                          <select required className="field mt-1" value={line.destinationCustodyAccountId}
                            onChange={(event) => setRequestLines((current) => current.map((item) => item.id === line.id
                              ? { ...item, destinationCustodyAccountId: event.target.value } : item))}>
                            <option value="" disabled>Select destination custody</option>
                            {destinationCustody.map((account) => <option key={account.id} value={account.id}>{account.accountType} · {account.id.slice(0, 8)}</option>)}
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
              <label className="block text-sm">Transfer reason
                <textarea required name="reason" minLength={3} maxLength={1000} className="field mt-1" rows={2} />
              </label>
              <button type="submit" className="btn" disabled={busy || !destinationBranchId || !transitLocationId}>Submit transfer request</button>
            </>
          )}
        </form>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Transfer register</p><h3 className="mt-1 font-semibold">Transfers involving this branch</h3></div><span className="rounded-full border border-line bg-card px-3 py-1.5 text-xs text-muted">{model.transfers.length} records in current branch scope</span></div>
        {model.transfers.length === 0 ? (
          <p className="card text-sm text-muted">No inter-branch transfers are recorded for this branch.</p>
        ) : model.transfers.map((transfer) => {
          const side = currentSide(transfer);
          if (!side) return null;
          const ownApproval = side === 'source' ? transfer.sourceApprovedBy : transfer.destinationApprovedBy;
          const otherApproval = side === 'source' ? transfer.destinationApprovedBy : transfer.sourceApprovedBy;
          const canApprove = branchCapabilities.has('approve_transfer') && !ownApproval
            && otherApproval !== userId && transfer.state === 'requested' && transfer.requestedBy !== userId;
          const canDispatch = side === 'source' && branchCapabilities.has('dispatch_transfer') && transfer.state === 'approved';
          const canReceive = side === 'destination' && branchCapabilities.has('receive_transfer')
            && ['dispatched', 'partially_received'].includes(transfer.state);
          const currentReconApproval = side === 'source'
            ? transfer.sourceReconciliationApprovedBy : transfer.destinationReconciliationApprovedBy;
          const otherReconApproval = side === 'source'
            ? transfer.destinationReconciliationApprovedBy : transfer.sourceReconciliationApprovedBy;
          const canReviewReconciliation = branchCapabilities.has('approve_transfer')
            && transfer.state === 'reconciling' && !!transfer.reconciliationEventId
            && !currentReconApproval && transfer.reconciliationSubmittedBy !== userId
            && transfer.requestedBy !== userId && transfer.dispatchedBy !== userId && transfer.receiptRecordedBy !== userId
            && otherReconApproval !== userId;
          const receiptByLine = new Map(transfer.receiptLines.map((line) => [Number(line.line_number), line]));
          const outstanding = transfer.requestLines.map((line) => {
            const receipt = receiptByLine.get(line.lineNumber);
            const received = quantity(receipt?.accepted_quantity) + quantity(receipt?.damaged_quantity)
              + quantity(receipt?.expired_quantity) + quantity(receipt?.recalled_quantity);
            return { ...line, shortage: Math.max(0, Number(line.quantityBase) - received) };
          }).filter((line) => line.shortage > 0);
          const canReconcile = transfer.state === 'partially_received' && canSubmitReconciliation(transfer)
            && outstanding.length > 0 && !transfer.reconciliationEventId;
          const receiveLocations = receivingLocations;
          const receivingLocationId = receivingLocationByTransfer[transfer.id] ?? '';
          const receiveAccounts = model.custodyAccounts.filter((account) =>
            account.branchId === branchId && account.locationId === receivingLocationId && account.accountType === 'location');
          const quarantineLocationId = quarantineLocationByTransfer[transfer.id] ?? '';
          const quarantineAccounts = model.custodyAccounts.filter((account) =>
            account.branchId === branchId && account.locationId === quarantineLocationId && account.accountType === 'quarantine');
          const hasReviewCapability = branchCapabilities.has('approve_transfer');

          return (
            <article key={transfer.id} className="overflow-hidden rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-surface p-3">
                <div className="min-w-0">
                  <p className="font-semibold">{transfer.sourceBranchName} → {transfer.destinationBranchName}</p>
                  <p className="mt-1 break-all text-[11px] text-muted">{transfer.id}</p>
                  {transfer.reason && <p className="mt-2 text-sm">{transfer.reason}</p>}
                  <p className="mt-2 text-xs text-muted">{transfer.requestedAt ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(transfer.requestedAt)) : 'Date unavailable'}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <span className={'badge border capitalize ' + transferStateTone(transfer.state)}>{transferStateLabel(transfer.state)}</span>
                  <span className="rounded-full border border-line px-2 py-1 text-xs">{side === 'source' ? 'Source branch' : 'Destination branch'}</span>
                </div>
              </div>
              <div className="grid gap-2 rounded-xl bg-bg p-3 text-xs text-muted sm:grid-cols-2">
                <p>Source approval: {transfer.sourceApprovedBy ? 'Recorded' : 'Pending'}</p>
                <p>Destination approval: {transfer.destinationApprovedBy ? 'Recorded' : 'Pending'}</p>
                <p>Dispatched: {transfer.dispatchedBy ? 'Yes' : 'No'}</p>
                <p>Receipt: {transfer.receiptEventId ? 'Recorded' : 'Pending'}</p>
              </div>
              {transfer.requestLines.map((line) => (
                <div key={line.lineNumber} className="rounded-xl border border-line p-3 text-xs">
                  <p>Line {line.lineNumber} · Variant {line.variantId} · Quantity {line.quantityBase}</p>
                  {line.batchId && <p className="text-muted">Batch {line.batchId}</p>}
                </div>
              ))}
              {transfer.receiptLines.filter((line) => quantity(line.wrong_item_quantity) > 0).map((receiptLine) => {
                const lineNumber = Number(receiptLine.line_number);
                const identified = transfer.wrongItems.find((item) =>
                  item.receiptEventId === transfer.receiptEventId && item.lineNumber === lineNumber);
                return <InventoryWrongItemOperations
                  key={`wrong-item-${transfer.id}-${lineNumber}`}
                  branchId={branchId}
                  transfer={transfer}
                  model={model}
                  variants={variants}
                  userId={userId}
                  wrongItem={identified}
                  receiptLine={identified ? undefined : receiptLine}
                />;
              })}

              {canApprove && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn" disabled={busy} onClick={() => approve(transfer, side, 'approve')}>Approve {side} side</button>
                  <button type="button" className="btn-ghost" disabled={busy} onClick={() => approve(transfer, side, 'reject', 'Transfer rejected by branch reviewer')}>Reject transfer</button>
                </div>
              )}
              {transfer.requestedBy === userId && transfer.state === 'requested' && <p className="text-xs text-muted">You requested this transfer; you cannot approve either side.</p>}
              {otherApproval === userId && !ownApproval && <p className="text-xs text-muted">You already approved the other branch side. A different reviewer must approve this side.</p>}
              {canDispatch && <button type="button" className="btn" disabled={busy} onClick={() => dispatch(transfer)}>Dispatch from source branch</button>}

              {canReceive && (
                <form className="space-y-3 border-t border-line pt-3" onSubmit={(event) => receiveTransfer(transfer, event)}>
                  <h4 className="font-semibold">Record destination receipt</h4>
                  {transfer.requestLines.map((line) => (
                    <div key={line.lineNumber} className="grid gap-2 sm:grid-cols-2">
                      <p className="text-sm sm:col-span-2">Line {line.lineNumber} · Requested {line.quantityBase}</p>
                      <label className="text-xs">Accepted<input name={`accepted_${line.lineNumber}`} defaultValue="0" className="field mt-1" inputMode="decimal" /></label>
                      <label className="text-xs">Damaged<input name={`damaged_${line.lineNumber}`} defaultValue="0" className="field mt-1" inputMode="decimal" /></label>
                      <label className="text-xs">Expired<input name={`expired_${line.lineNumber}`} defaultValue="0" className="field mt-1" inputMode="decimal" /></label>
                      <label className="text-xs">Recalled<input name={`recalled_${line.lineNumber}`} defaultValue="0" className="field mt-1" inputMode="decimal" /></label>
                      <label className="text-xs">Wrong item quantity<input name={`wrong_${line.lineNumber}`} defaultValue="0" className="field mt-1" inputMode="decimal" /></label>
                      <label className="text-xs sm:col-span-2">Discrepancy reason<input name={`reason_${line.lineNumber}`} className="field mt-1" maxLength={1000} /></label>
                      <label className="text-xs sm:col-span-2">Wrong-item description<input name={`description_${line.lineNumber}`} className="field mt-1" maxLength={500} /></label>
                    </div>
                  ))}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-sm">Receiving location<select name="receivingLocationId" required className="field mt-1" value={receivingLocationId} onChange={(event) => setReceivingLocationByTransfer((current) => ({ ...current, [transfer.id]: event.target.value }))}><option value="" disabled>Select location</option>{receiveLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
                    <label className="text-sm">Receiving custody account<select name="receivingCustodyAccountId" required className="field mt-1" defaultValue=""><option value="" disabled>Select account</option>{receiveAccounts.map((account) => <option key={account.id} value={account.id}>{account.id.slice(0, 8)}</option>)}</select></label>
                    <label className="text-sm">Quarantine location (required for exceptions)<select name="quarantineLocationId" className="field mt-1" value={quarantineLocationId} onChange={(event) => setQuarantineLocationByTransfer((current) => ({ ...current, [transfer.id]: event.target.value }))}><option value="">Not required</option>{quarantineLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
                    <label className="text-sm">Quarantine custody account<select name="quarantineCustodyAccountId" className="field mt-1" defaultValue=""><option value="">Not required</option>{quarantineAccounts.map((account) => <option key={account.id} value={account.id}>{account.id.slice(0, 8)}</option>)}</select></label>
                  </div>
                  <button type="submit" className="btn" disabled={busy}>Record receipt</button>
                </form>
              )}

              {canReconcile && (
                <form className="space-y-3 border-t border-line pt-3" onSubmit={(event) => submitReconciliation(transfer, event)}>
                  <h4 className="font-semibold">Submit shortage reconciliation</h4>
                  <p className="text-xs text-muted">The database checks that every outstanding shortage is reconciled exactly. Posting occurs only after independent approval from both branches.</p>
                  {outstanding.map((line) => (
                    <div key={line.lineNumber} className="grid gap-2 sm:grid-cols-2">
                      <p className="text-sm sm:col-span-2">Line {line.lineNumber} · Outstanding {line.shortage}</p>
                      <label className="text-xs">Write-off quantity<input name={`shortage_${line.lineNumber}`} defaultValue={String(line.shortage)} className="field mt-1" inputMode="decimal" /></label>
                      <label className="text-xs">Reason<input name={`reason_${line.lineNumber}`} required minLength={3} maxLength={1000} className="field mt-1" /></label>
                    </div>
                  ))}
                  <label className="block text-sm">Overall reconciliation reason<input name="overallReason" required minLength={3} maxLength={1000} className="field mt-1" /></label>
                  <button type="submit" className="btn" disabled={busy}>Submit reconciliation for dual review</button>
                </form>
              )}

              {canReviewReconciliation && (
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  <button type="button" className="btn" disabled={busy} onClick={() => approveReconciliation(transfer, side, 'approve')}>Approve {side} reconciliation</button>
                  <button type="button" className="btn-ghost" disabled={busy} onClick={() => approveReconciliation(transfer, side, 'reject', 'Reconciliation rejected by branch reviewer')}>Reject reconciliation</button>
                </div>
              )}
              {transfer.reconciliationSubmittedBy === userId && <p className="text-xs text-muted">You submitted this reconciliation; you cannot approve it.</p>}
              {otherReconApproval === userId && !currentReconApproval && <p className="text-xs text-muted">A different reviewer must approve the other branch side.</p>}
              {transfer.state === 'requested' && hasReviewCapability && !canApprove && !ownApproval && transfer.requestedBy !== userId && <p className="text-xs text-muted">This branch cannot approve this transfer under the current review state or approval policy.</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
