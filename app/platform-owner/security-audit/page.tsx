import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { createClient } from '@/lib/supabase/server';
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
      <header className="mb-7 overflow-hidden rounded-3xl border border-[#294441] bg-[#172B2A] p-5 text-white shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D8C49B]">Lilland · Restricted control plane</p>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/90"><span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-[#D8C49B]" /> AAL2 owner session</span>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Platform security audit</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/70">
              Investigate platform-wide capability and global-account security events. This append-only ledger is separate from Salon branch audit records.
            </p>
          </div>
          <a className="inline-flex min-h-10 items-center rounded-xl border border-white/20 px-4 text-sm font-medium text-white transition hover:bg-white/10" href="/platform-owner">Back to control centre</a>
        </div>
      </header>
      <PlatformSecurityAuditExplorer events={events} />
    </main>
  );
}
