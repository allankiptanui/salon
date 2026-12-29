import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/page-header';
import { PlatformSecurityAuditExplorer, type PlatformSecurityAuditEvent } from '@/components/platform-owner/platform-security-audit-explorer';

export const metadata: Metadata = { title: 'Platform security audit' };
export const dynamic = 'force-dynamic';

export default async function PlatformSecurityAuditPage() {
  await requirePlatformOwner();
  const db = await createClient();
  const { data, error } = await db.rpc('platform_owner_list_security_audit_events', { p_limit: 100 });
  if (error) throw new Error('platform_security_audit_unavailable');

  const events = (data ?? []) as PlatformSecurityAuditEvent[];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
      <PageHeader
        title="Platform security audit"
        description="Recent platform-wide capability and global-account security events. This append-only ledger is separate from Salon branch audit records."
        actions={<a className="btn-ghost" href="/platform-owner">Back to platform overview</a>}
      />
      <PlatformSecurityAuditExplorer events={events} />
    </main>
  );
}
