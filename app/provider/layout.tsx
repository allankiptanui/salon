import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

const independentLinks = [
  { href: '/provider/bookings', label: 'Bookings' },
  { href: '/provider/calendar', label: 'Calendar' },
  { href: '/provider/setup', label: 'Professional profile' },
  { href: '/provider/settings', label: 'Locations & availability' },
  { href: '/provider/billing', label: 'Billing' }
];

export default async function ProviderWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/login?next=/provider');

  const { data: profile, error: profileError } = await admin().from('profiles')
    .select('suspended_at,deleted_at')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError || !profile || profile.suspended_at || profile.deleted_at) {
    redirect('/login?reason=account_unavailable');
  }

  let links = independentLinks;
  if (user) {
    const [{ data: independent }, { data: salon }] = await Promise.all([
      db.from('provider_account_memberships').select('id')
        .eq('user_id', user.id).eq('active', true).in('role', ['owner', 'admin']).limit(1),
      db.from('salon_memberships').select('id')
        .eq('user_id', user.id).eq('active', true).in('role', ['owner', 'admin']).limit(1)
    ]);
    if (!(independent?.length) && salon?.length) {
      links = [{ href: '/provider/billing', label: 'Billing' }];
    }
  }

  return <>
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link href={links.length > 1 ? '/provider/bookings' : '/provider/billing'} className="font-semibold tracking-tight">Lilland <span className="font-normal text-muted">· Provider workspace</span></Link>
        <nav aria-label={links.length > 1 ? 'Independent provider navigation' : 'Salon billing navigation'} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {links.map(link => <Link key={link.href} href={link.href} className="text-muted transition-colors hover:text-ink">{link.label}</Link>)}
        </nav>
      </div>
    </header>
    {children}
  </>;
}
