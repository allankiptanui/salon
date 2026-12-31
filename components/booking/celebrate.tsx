// One short burst and a tick that draws itself. Reduced-motion settings stop both.
export function Celebrate() {
  return (
    <div aria-hidden className="relative mx-auto mb-4 h-24 w-24">
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className="confetti" style={{ '--a': `${i * 20}deg`, '--d': `${64 + (i % 3) * 26}px`, background: `rgb(var(--${['brand', 'gold', 'ok'][i % 3]}))`, animationDelay: `${250 + (i % 4) * 40}ms` } as React.CSSProperties} />
      ))}
      <svg viewBox="0 0 96 96" className="h-24 w-24 text-ok" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <circle pathLength={1} className="strand" cx="48" cy="48" r="43" />
        <path pathLength={1} className="strand" style={{ animationDelay: '700ms', animationDuration: '600ms' }} d="M28 50l14 14 28-30" />
      </svg>
    </div>
  );
}
