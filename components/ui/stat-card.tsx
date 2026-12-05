export function StatCard({ label, value, hint, trend }: { label: string; value: string | number; hint?: string; trend?: { text: string; up: boolean | null } }) {
  return (
    <div className="card">
      <p className="label !mb-2">{label}</p>
      <p className="font-display text-2xl font-semibold leading-none sm:text-[1.75rem] 2xl:text-3xl">{value}</p>
      {(hint || trend) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          {trend && <span className={trend.up === null ? '' : trend.up ? 'font-medium text-ok' : 'font-medium text-danger'}>{trend.up === true ? '↑ ' : trend.up === false ? '↓ ' : ''}{trend.text}</span>}
          {hint && <span>{hint}</span>}
        </p>
      )}
    </div>
  );
}
