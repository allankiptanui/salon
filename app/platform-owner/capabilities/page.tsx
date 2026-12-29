import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { admin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { PlatformCapabilityControls } from './platform-capability-controls';

export const metadata: Metadata = { title: 'Platform capability management' };
export const dynamic = 'force-dynamic';

export default async function PlatformCapabilitiesPage() {
  const { userId } = await requirePlatformOwner();
  const adminDb = admin();
  const userDb = await createClient();

  const [{ data: profiles, error: profilesError }, { data: grants, error: grantsError }] = await Promise.all([
    adminDb.from('profiles')
      .select('id,full_name,email,role')
      .is('suspended_at', null)
      .is('deleted_at', null)
      .order('full_name')
      .limit(500),
    userDb.rpc('platform_owner_list_capability_grants')
  ]);

  if (profilesError || grantsError) {
    throw new Error('platform_capability_management_unavailable');
  }

  const users = (profiles ?? [])
    .filter(profile => profile.id !== userId)
    .map(profile => ({
      id: profile.id,
      name: profile.full_name ?? 'Unnamed account',
      email: profile.email,
      profileRole: profile.role
    }));

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-7 overflow-hidden rounded-3xl border border-[#294441] bg-[#172B2A] p-5 text-white shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D8C49B]">Lilland · Restricted control plane</p>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/90">AAL2 owner session</span>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Platform capability management</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/70">
              Grant and revoke Marketplace moderation independently from Salon roles. Legacy catalogue-editor grants remain visible for revocation. Every change requires MFA and creates an immutable audit record.
            </p>
          </div>
          <a className="inline-flex min-h-10 items-center rounded-xl border border-white/20 px-4 text-sm font-medium text-white transition hover:bg-white/10" href="/platform-owner">Back to control centre</a>
        </div>
      </header>
      <PlatformCapabilityControls users={users} grants={grants ?? []} />
    </main>
  );
}
