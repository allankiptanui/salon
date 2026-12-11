import { statusPresentation } from '@/lib/salon/status-presentation';

const TONES = {
  success: 'bg-ok/15 text-ok',
  warning: 'bg-gold/20 text-brand',
  danger: 'bg-danger/10 text-danger',
  info: 'bg-brand/15 text-brand',
  neutral: 'bg-fg/10 text-muted'
} as const;

export function StatusBadge({ status, className = '' }: { status: string; className?: string }) {
  const presentation = statusPresentation(status);
  return (
    <span
      className={`badge ${TONES[presentation.tone]} ${className}`}
      data-status={status}
      aria-label={presentation.label}
    >
      {presentation.label}
    </span>
  );
}
