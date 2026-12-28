'use client';

export default function RoleErrorBoundary({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[50vh] max-w-2xl flex-col justify-center px-4 py-12">
      <div role="alert" className="card border border-danger/30 bg-danger/5 p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-danger">Workspace error</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">This page could not be displayed</h1>
        <p className="mt-2 text-sm text-muted">Your data has not been changed by this display error. Retry the page; if it continues, contact an administrator with the error reference.</p>
        {error.digest && <p className="mt-3 text-xs text-muted">Reference: {error.digest}</p>}
        <button type="button" className="btn mt-5" onClick={() => reset()}>Try again</button>
      </div>
    </main>
  );
}
