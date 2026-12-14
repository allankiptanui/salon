'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { MOVEMENT_LABELS, QUANTITY_RE, formatQuantity, kesToMinorString } from '@/lib/salon/inventory';
import { inventoryApi, newIdempotencyKey } from './api';

export type StockProduct = { id: string; sku: string; name: string; unit_of_measure: string };
export type StockLocation = { id: string; name: string; branch_name: string };
/** key = `${locationId}:${productId}` -> quantity on hand */
export type AvailableMap = Record<string, number>;

const OPS = [
  { value: 'adjustment', label: 'Stock adjustment (count correction)' },
  { value: 'wastage', label: 'Wastage (spilled, expired, used up)' },
  { value: 'damaged', label: 'Damaged stock' },
  { value: 'opening', label: 'Opening balance (first stock at a location)' }
] as const;
const locLabel = (l?: StockLocation) => (l ? `${l.name} · ${l.branch_name}` : '');

export function StockChangeForm({ products, locations, available }: { products: StockProduct[]; locations: StockLocation[]; available: AvailableMap }) {
  const router = useRouter();
  const { toast } = useToast();
  const [type, setType] = useState<'adjustment' | 'wastage' | 'damaged' | 'opening'>('adjustment');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('decrease');
  const [locationId, setLocation] = useState('');
  const [productId, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);

  const product = products.find((p) => p.id === productId);
  const location = locations.find((l) => l.id === locationId);
  const onHand = available[`${locationId}:${productId}`] ?? 0;
  const adds = type === 'opening' || (type === 'adjustment' && direction === 'increase');
  const needsReason = type !== 'opening';

  function review(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!locationId || !productId) return setError('Choose a location and a product.');
    if (!QUANTITY_RE.test(quantity) || Number(quantity) <= 0) return setError('Enter a quantity greater than zero (up to 3 decimals).');
    if (adds && !kesToMinorString(unitCost)) return setError('Enter the cost per unit in KES.');
    if (needsReason && reason.trim().length < 3) return setError('Enter a reason of at least 3 characters.');
    if (!adds && Number(quantity) > onHand) return setError(`Only ${formatQuantity(onHand)} ${product?.unit_of_measure ?? ''} is available at this location.`);
    setConfirm(true);
  }

  async function submit() {
    keyRef.current ??= newIdempotencyKey();
    setBusy(true);
    const r = await inventoryApi<{ balance_after?: number | string }>('POST', '/api/v1/salon/inventory/adjustments', {
      locationId, productId, type, ...(type === 'adjustment' ? { direction } : {}), quantity,
      ...(adds ? { unitCostMinor: kesToMinorString(unitCost) } : {}), reason: reason.trim(), idempotencyKey: keyRef.current
    });
    setBusy(false);
    setConfirm(false);
    if (!r.ok) {
      // an idempotency conflict means this key belongs to a different request: start a fresh operation
      if (r.code === 'idempotency_conflict') keyRef.current = null;
      return setError(r.message);
    }
    keyRef.current = null;
    toast(`Recorded. New balance at this location: ${formatQuantity(r.data?.balance_after)} ${product?.unit_of_measure ?? ''}.`);
    setQuantity(''); setUnitCost(''); setReason('');
    router.refresh();
  }

  const verb = type === 'opening' ? 'Add opening balance of' : type === 'adjustment' ? (direction === 'increase' ? 'Increase stock by' : 'Decrease stock by') : `Write off (${MOVEMENT_LABELS[type].toLowerCase()})`;
  return (
    <form onSubmit={review} className="card space-y-3" noValidate>
      <h3 className="font-display text-xl font-semibold">Stock adjustments, wastage and damaged goods</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Operation
          <select className="field mt-1" value={type} onChange={(e) => { setType(e.target.value as typeof type); setError(''); }}>
            {OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {type === 'adjustment' && (
          <label className="text-sm">Direction
            <select className="field mt-1" value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
              <option value="decrease">Decrease (found less than recorded)</option>
              <option value="increase">Increase (found more than recorded)</option>
            </select>
          </label>
        )}
        <label className="text-sm">Location
          <select className="field mt-1" value={locationId} onChange={(e) => setLocation(e.target.value)}>
            <option value="">Select a location</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{locLabel(l)}</option>)}
          </select>
        </label>
        <label className="text-sm">Product
          <select className="field mt-1" value={productId} onChange={(e) => setProduct(e.target.value)}>
            <option value="">Select a product</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
          </select>
        </label>
        <label className="text-sm">Quantity{product ? ` (${product.unit_of_measure})` : ''}
          <input className="field mt-1" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0" />
          {locationId && productId && <span className="mt-1 block text-xs text-muted">On hand here: {formatQuantity(onHand)} {product?.unit_of_measure}</span>}
        </label>
        {adds && (
          <label className="text-sm">Cost per unit (KES)
            <input className="field mt-1" inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="0.00" />
          </label>
        )}
      </div>
      {needsReason && (
        <label className="block text-sm">Reason (required, kept in the audit trail)
          <input className="field mt-1" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Monthly stock count, bottle cracked in delivery" />
        </label>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn" disabled={busy}>Review and record</button>
      <ConfirmDialog open={confirm} busy={busy} danger={type !== 'opening'} title="Record this stock movement?"
        description="This is written to the permanent stock ledger. It cannot be edited or deleted; a mistake can only be corrected with another movement."
        confirmLabel="Record movement" onConfirm={submit} onCancel={() => setConfirm(false)}>
        <p className="mt-4 rounded-xl bg-champagne/60 p-3 text-sm">
          {verb} <strong>{formatQuantity(quantity)} {product?.unit_of_measure}</strong> of <strong>{product?.name}</strong> at <strong>{locLabel(location)}</strong>.
          {needsReason && <span className="mt-1 block text-muted">Reason: {reason.trim()}</span>}
        </p>
      </ConfirmDialog>
    </form>
  );
}

export function TransferForm({ products, locations, sourceLocationIds, available }: { products: StockProduct[]; locations: StockLocation[]; sourceLocationIds: string[]; available: AvailableMap }) {
  const router = useRouter();
  const { toast } = useToast();
  const [fromId, setFrom] = useState('');
  const [toId, setTo] = useState('');
  const [productId, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);

  const sources = locations.filter((l) => sourceLocationIds.includes(l.id));
  const product = products.find((p) => p.id === productId);
  const from = locations.find((l) => l.id === fromId);
  const to = locations.find((l) => l.id === toId);
  const onHand = available[`${fromId}:${productId}`] ?? 0;

  function review(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!fromId || !toId || !productId) return setError('Choose the product, the source and the destination.');
    if (fromId === toId) return setError('Choose two different locations.');
    if (!QUANTITY_RE.test(quantity) || Number(quantity) <= 0) return setError('Enter a quantity greater than zero (up to 3 decimals).');
    if (Number(quantity) > onHand) return setError(`Only ${formatQuantity(onHand)} ${product?.unit_of_measure ?? ''} is available at the source.`);
    if (reason.trim().length < 3) return setError('Enter a reason of at least 3 characters.');
    setConfirm(true);
  }
  async function submit() {
    keyRef.current ??= newIdempotencyKey();
    setBusy(true);
    const r = await inventoryApi('POST', '/api/v1/salon/inventory/transfers', {
      fromLocationId: fromId, toLocationId: toId, productId, quantity, reason: reason.trim(), idempotencyKey: keyRef.current
    });
    setBusy(false);
    setConfirm(false);
    if (!r.ok) {
      if (r.code === 'idempotency_conflict') keyRef.current = null;
      return setError(r.message);
    }
    keyRef.current = null;
    toast('Transfer completed. Both locations were updated together.');
    setQuantity(''); setReason('');
    router.refresh();
  }
  return (
    <form onSubmit={review} className="card space-y-3" noValidate>
      <h3 className="font-display text-xl font-semibold">Transfer stock between locations or branches</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Product
          <select className="field mt-1" value={productId} onChange={(e) => setProduct(e.target.value)}>
            <option value="">Select a product</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
          </select>
        </label>
        <label className="text-sm">From (your branches)
          <select className="field mt-1" value={fromId} onChange={(e) => setFrom(e.target.value)}>
            <option value="">Select source</option>
            {sources.map((l) => <option key={l.id} value={l.id}>{locLabel(l)}</option>)}
          </select>
        </label>
        <label className="text-sm">To
          <select className="field mt-1" value={toId} onChange={(e) => setTo(e.target.value)}>
            <option value="">Select destination</option>
            {locations.filter((l) => l.id !== fromId).map((l) => <option key={l.id} value={l.id}>{locLabel(l)}</option>)}
          </select>
        </label>
        <label className="text-sm">Quantity{product ? ` (${product.unit_of_measure})` : ''}
          <input className="field mt-1" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0" />
          {fromId && productId && <span className="mt-1 block text-xs text-muted">Available at source: {formatQuantity(onHand)} {product?.unit_of_measure}</span>}
        </label>
      </div>
      <label className="block text-sm">Reason
        <input className="field mt-1" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Restock second branch" />
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn" disabled={busy}>Review transfer</button>
      <ConfirmDialog open={confirm} busy={busy} title="Complete this transfer?"
        description="Stock leaves the source and arrives at the destination in a single step. Both records are permanent."
        confirmLabel="Complete transfer" onConfirm={submit} onCancel={() => setConfirm(false)}>
        <p className="mt-4 rounded-xl bg-champagne/60 p-3 text-sm">
          Move <strong>{formatQuantity(quantity)} {product?.unit_of_measure}</strong> of <strong>{product?.name}</strong> from <strong>{locLabel(from)}</strong> to <strong>{locLabel(to)}</strong>.
          <span className="mt-1 block text-muted">Reason: {reason.trim()}</span>
        </p>
      </ConfirmDialog>
    </form>
  );
}
