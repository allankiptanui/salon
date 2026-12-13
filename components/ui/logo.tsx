// Lilland's monogram: a fine gold ring, forest-green field, and botanical L.
export function Logo({ name = 'Lilland Salon', compact = false }: { name?: string; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="38" height="38" viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="20" cy="20" r="18.4" fill="rgb(var(--brand))" stroke="rgb(var(--gold))" strokeWidth="1.15" />
        <circle cx="20" cy="20" r="15.7" stroke="rgb(var(--gold) / .6)" strokeWidth=".55" />
        <path d="M14.1 8.8v21.5c0 .9.5 1.4 1.4 1.4h10.1" stroke="rgb(var(--brand-fg))" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M26.3 8.2c-.5 4.6-3.3 7.1-8.5 7.7 1.2-4.9 4.1-7.5 8.5-7.7Z" fill="rgb(var(--gold))" />
        <path d="M28.8 17.2c-4.2.5-6.7 3-7.5 7.3 4.6-.6 7.1-3 7.5-7.3Z" fill="rgb(var(--gold))" />
        <path d="M29.4 8.5c-1.6 2.3-1.7 4.6-.1 6.7 2-2.2 2.1-4.4.1-6.7Z" fill="rgb(var(--brand-fg))" />
      </svg>
      {!compact && <span className="font-display text-xl font-semibold leading-none tracking-tight">{name}</span>}
    </span>
  );
}
