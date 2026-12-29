export default function PlatformOwnerLoading() {
  return (
    <main aria-label="Loading Platform Owner workspace" className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="animate-pulse space-y-5" aria-hidden="true">
        <div className="h-8 w-72 rounded-lg bg-fg/10" />
        <div className="h-4 max-w-xl rounded bg-fg/10" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => <div key={index} className="h-28 rounded-2xl border border-line bg-card" />)}
        </div>
        <div className="h-64 rounded-2xl border border-line bg-card" />
      </div>
      <p className="sr-only" role="status">Loading Platform Owner workspace.</p>
    </main>
  );
}
