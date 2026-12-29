'use client';

export default function PlatformOwnerError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <section className="rounded-2xl border border-danger/30 bg-card p-6" role="alert">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-danger">Workspace unavailable</p>
        <h1 className="mt-2 text-2xl font-semibold">Platform data could not be loaded</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          The page could not complete its request. No action should be assumed to have succeeded. Retry the page, and verify the current record state before repeating a privileged operation.
        </p>
        <button type="button" onClick={() => reset()} className="btn mt-5">Try again</button>
      </section>
    </main>
  );
}
