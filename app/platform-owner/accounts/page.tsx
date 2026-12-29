import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { GlobalAccountDirectory } from '@/components/platform-owner/global-account-directory';

export const metadata: Metadata = { title: 'Global account access' };
export const dynamic = 'force-dynamic';

export default async function PlatformOwnerAccountsPage() {
  const { userId } = await requirePlatformOwner();

  const db = admin();
  const { data, error } = await db.from('profiles')
    .select('id,full_name,email,phone,role,suspended_at,created_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) throw new Error('platform_account_directory_unavailable');

  const accounts = (data ?? []).filter(profile => profile.id !== userId).map(profile => ({
    id: profile.id,
    name: profile.full_name ?? 'Unnamed account',
    email: profile.email,
    phone: profile.phone,
    role: profile.role,
    suspendedAt: profile.suspended_at,
    createdAt: profile.created_at
  }));

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
      <PageHeader
        title="Global account access"
        description="Platform-wide suspension and restoration. This does not change Salon memberships, branch assignments or historical bookings."
        actions={<a className="btn-ghost" href="/platform-owner">Back to platform control centre</a>}
      />
      <GlobalAccountDirectory initialAccounts={accounts} />
    </main>
  );
}
