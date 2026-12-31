// Small scenes for the two front-door cards. They draw once, then move only while hovered or focused.
export function SalonScene() {
  return (
    <svg viewBox="0 0 240 130" aria-hidden className="scene mx-auto h-32 w-full max-w-xs" fill="none" strokeLinecap="round">
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} pathLength={1} className="strand sway" style={{ animationDelay: `${i * 100}ms` }} stroke={`rgb(var(--${i % 2 ? 'gold' : 'brand'}))`} strokeWidth={i % 2 ? 3 : 6}
          d={`M${30 + i * 16} 8C${-4 + i * 18} 50 ${92 + i * 10} 76 ${46 + i * 17} 124`} />
      ))}
      <g stroke="rgb(var(--fg))" strokeWidth="5">
        <g className="blade-a"><path d="M150 82L212 34" /><circle cx="140" cy="90" r="13" /></g>
        <g className="blade-b"><path d="M150 48L212 96" /><circle cx="140" cy="40" r="13" /></g>
      </g>
      <circle cx="180" cy="65" r="3.5" fill="rgb(var(--gold))" />
    </svg>
  );
}

export function MarketScene() {
  return (
    <svg viewBox="0 0 240 130" aria-hidden className="scene mx-auto h-32 w-full max-w-xs" fill="none" strokeLinecap="round">
      <g stroke="rgb(var(--line))" strokeWidth="8"><path d="M5 40H235M5 96H235M60 5V125M172 5V125M60 96L172 40" /></g>
      <path pathLength={1} className="strand" d="M60 96L116 68L172 40" stroke="rgb(var(--brand))" strokeWidth="4" />
      {([[60, 96, 'brand'], [172, 40, 'brand'], [200, 96, 'gold'], [28, 40, 'gold']] as const).map(([x, y, c], i) => (
        <g key={i} className="pin" style={{ animationDelay: `${300 + i * 160}ms` }}>
          <g className="bob" style={{ animationDelay: `${i * 120}ms` }}>
            <path d={`M${x} ${y}C${x - 17} ${y - 18} ${x - 13} ${y - 34} ${x} ${y - 34}S${x + 17} ${y - 18} ${x} ${y}Z`} fill={`rgb(var(--${c}))`} />
            <circle cx={x} cy={y - 23} r="4.5" fill="rgb(var(--card))" />
          </g>
        </g>
      ))}
    </svg>
  );
}
