export default function InventoryLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-7" aria-label="Loading inventory workspace">
      <div className="animate-pulse space-y-3" aria-hidden="true">
        <div className="h-9 w-56 rounded-lg bg-fg/10" />
        <div className="h-4 max-w-2xl rounded bg-fg/10" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5" aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="card h-24 animate-pulse"><div className="h-3 w-2/3 rounded bg-fg/10" /><div className="mt-4 h-6 w-1/2 rounded bg-fg/10" /></div>)}
      </div>
      <div className="card animate-pulse space-y-3" aria-hidden="true">
        <div className="h-5 w-40 rounded bg-fg/10" />
        <div className="grid gap-3 md:grid-cols-3"><div className="h-11 rounded-xl bg-fg/10" /><div className="h-11 rounded-xl bg-fg/10" /><div className="h-11 rounded-xl bg-fg/10" /></div>
      </div>
      <div className="grid gap-3 md:grid-cols-2" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="card h-36 animate-pulse"><div className="h-4 w-1/2 rounded bg-fg/10" /><div className="mt-5 h-3 w-full rounded bg-fg/10" /><div className="mt-2 h-3 w-3/4 rounded bg-fg/10" /></div>)}
      </div>
      <p role="status" className="sr-only">Loading inventory data.</p>
    </div>
  );
}
