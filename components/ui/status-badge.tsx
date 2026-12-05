// One place that decides how every appointment / payment status looks (colour is never the only cue: the label is always shown).
const TONES: Record<string, string> = {
  pending: 'bg-gold/20 text-brand',
  confirmed: 'bg-ok/15 text-ok',
  completed: 'bg-fg/10 text-muted',
  cancelled: 'bg-danger/10 text-danger',
  no_show: 'bg-danger/10 text-danger',
  paid: 'bg-ok/15 text-ok',
  unpaid: 'bg-fg/10 text-muted',
  refunded: 'bg-gold/20 text-brand',
  suspended: 'bg-danger/10 text-danger'
};
export function StatusBadge({ status, className = '' }: { status: string; className?: string }) {
  return <span className={`badge ${TONES[status] ?? 'bg-fg/10 text-muted'} ${className}`}>{status.replace('_', ' ')}</span>;
}
