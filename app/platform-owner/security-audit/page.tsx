import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/page-header';

export const metadata: Metadata = { title: 'Platform security audit' };
export const dynamic = 'force-dynamic';

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Nairobi'
  }).format(new Date(value));
}

export default async function PlatformSecurityAuditPage() {
  await requirePlatformOwner();
  const db = await createClient();
  const { data, error } = await db.rpc('platform_owner_list_security_audit_events', { p_limit: 100 });
  if (error) throw new Error('platform_security_audit_unavailable');

  const events: Array<{
    id: string;
    actor_user_id: string;
    target_user_id: string | null;
    event_type: string;
    reason: string;
    metadata: unknown;
    created_at: string;
  }> = data ?? [];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Platform security audit"
        description="Recent platform-wide capability and global-account security events. This ledger is append-only and separate from Salon branch audit records."
        actions={<a className="btn-ghost" href="/platform-owner">Back to platform control centre</a>}
      />
      {!events.length ? (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
          No platform security events have been recorded yet.
        </div>
      ) : (
        <ol className="mt-6 space-y-3">
          {events.map((event) => (
            <li key={event.id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{event.event_type}</p>
                <time className="text-xs text-muted">{formatDate(event.created_at)}</time>
              </div>
              <p className="mt-2 text-sm">{event.reason}</p>
              <dl className="mt-3 grid gap-2 text-xs text-muted sm:grid-cols-2">
                <div><dt className="font-medium">Actor</dt><dd className="break-all">{event.actor_user_id}</dd></div>
                <div><dt className="font-medium">Target</dt><dd className="break-all">{event.target_user_id ?? '—'}</dd></div>
              </dl>
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-muted">Event metadata</summary>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-muted p-3">{JSON.stringify(event.metadata, null, 2)}</pre>
              </details>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
