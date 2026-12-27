import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { admin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/page-header';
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
      <PageHeader
        title="Platform capability management"
        description="Grant and revoke Marketplace moderation independently from Salon roles. Subscription catalogue editing is reserved for the Lilland platform owner. Legacy catalogue-editor grants can still be revoked. Every change requires MFA and creates an immutable audit record."
        actions={<a className="btn-ghost" href="/platform-owner">Back to platform control centre</a>}
      />
      <PlatformCapabilityControls users={users} grants={grants ?? []} />
    </main>
  );
}
