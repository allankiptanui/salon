'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function QueryErrorState({
  title = 'Unable to load this information',
  message = 'Please try again. If the problem continues, contact an administrator.',
  actionLabel = 'Try again'
}: {
  title?: string;
  message?: string;
  actionLabel?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <div role="alert" aria-live="polite" className="card flex flex-col items-start gap-3 border border-danger/30 bg-danger/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold text-danger">{title}</p>
        <p className="mt-1 text-sm text-muted">{message}</p>
      </div>
      <button type="button" className="btn-ghost shrink-0" disabled={isPending}
        onClick={() => startTransition(() => router.refresh())}>
        {isPending ? 'Refreshing…' : actionLabel}
      </button>
    </div>
  );
}
