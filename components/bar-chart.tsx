// Dependency-free SVG bar chart (server component). Colours follow the theme tokens.
export function BarChart({ title, data, format = (n) => String(n) }: {
  title: string; data: { label: string; value: number }[]; format?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 560, H = 160, pad = 22, bw = (W - 20) / Math.max(1, data.length);
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <figure className="card">
      <figcaption className="label">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H + pad}`} className="w-full" role="img" aria-label={`${title}. Total ${format(total)}.`}>
        {data.map((d, i) => {
          const h = Math.round((d.value / max) * H);
          const x = 10 + i * bw;
          return (
            <g key={d.label}>
              <rect x={x + 3} y={H - h} width={Math.max(2, bw - 6)} height={h} rx={3} className="fill-brand" opacity={d.value ? 1 : 0.2}>
                <title>{`${d.label}: ${format(d.value)}`}</title>
              </rect>
              <text x={x + bw / 2} y={H + 15} textAnchor="middle" className="fill-muted" fontSize="10">{d.label}</text>
            </g>
          );
        })}
      </svg>
      <table className="sr-only"><caption>{title}</caption><tbody>
        {data.map((d) => <tr key={d.label}><th>{d.label}</th><td>{format(d.value)}</td></tr>)}
      </tbody></table>
    </figure>
  );
}
