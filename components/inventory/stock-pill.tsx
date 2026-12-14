import type { StockStatus } from '@/lib/salon/inventory';

const STYLE: Record<StockStatus, { cls: string; label: string }> = {
  ok: { cls: 'bg-ok/15 text-ok', label: 'In stock' },
  low: { cls: 'bg-gold/20 text-brand', label: 'Low stock' },
  out: { cls: 'bg-danger/10 text-danger', label: 'Out of stock' }
};
export function StockPill({ status }: { status: StockStatus }) {
  const s = STYLE[status];
  return <span className={`badge ${s.cls}`}>{s.label}</span>;
}
