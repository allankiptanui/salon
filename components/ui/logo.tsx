// Brand mark: a monogram inside a thin gold ring. Pure SVG, inherits colour from the theme.
export function Logo({ name = 'Lilland Salon', compact = false }: { name?: string; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden className="shrink-0">
        <circle cx="17" cy="17" r="15.5" stroke="rgb(var(--gold))" strokeWidth="1.2" />
        <path d="M13 9.5v13.2c0 .6.4 1 1 1h6.5" stroke="rgb(var(--fg))" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="21.5" cy="11" r="1.6" fill="rgb(var(--gold))" />
      </svg>
      {!compact && <span className="font-display text-xl font-semibold leading-none tracking-tight">{name}</span>}
    </span>
  );
}
