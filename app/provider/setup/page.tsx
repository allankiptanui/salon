import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { IndependentProviderSetup } from '@/components/independent-provider-setup';
import { IndependentProviderTrust } from '@/components/independent-provider-trust';

export const metadata: Metadata = { title: 'Independent professional setup' };
export const dynamic = 'force-dynamic';

export default async function ProviderSetupPage({ searchParams }: { searchParams: Promise<{ delivery?: string }> }) {
  const params = await searchParams;
  const initialDeliveryMode = params.delivery === 'studio' || params.delivery === 'mobile' ? params.delivery : null;
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/login?next=/provider/setup');
  if (!user.email_confirmed_at) redirect('/signup/professional?verification=pending');

  let applicationProgress: { id: string; application_status: string; reviewer_note: string | null; current_section: string; sections: Array<{ section_key: string; section_status: string; completed_at: string | null }> } | null = null;
  try {
    const serviceDb = admin();
    const { data: application } = await serviceDb.from('professional_applications')
      .select('id,application_status,reviewer_note,current_section').eq('user_id', user.id).maybeSingle();
    if (application) {
      const { data: sections } = await serviceDb.from('professional_application_sections')
        .select('section_key,section_status,completed_at').eq('application_id', application.id);
      applicationProgress = { ...application, sections: sections ?? [] };
    }
  } catch (progressError) {
    console.error('[professional-setup-page] application progress unavailable:', progressError instanceof Error ? progressError.message : 'unknown');
  }

  const { data: memberships, error } = await db.from('provider_account_memberships')
    .select('provider_account_id,provider_accounts!inner(id,account_name,provider_type,status)')
    .eq('user_id', user.id).eq('active', true);
  if (error) return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Professional setup</h1><p role="alert" className="card mt-5 text-sm text-danger">Provider access could not be loaded. Refresh and try again.</p></main>;

  const account = (memberships ?? []).find((m: any) => m.provider_accounts?.[0]?.provider_type === 'independent' && m.provider_accounts?.[0]?.status === 'active');
  let profile: any = null;
  let services: any[] = [];
  let portfolio: any[] = [];
  let verifications: any[] = [];
  if (account) {
    const { data: profiles } = await db.from('professional_profiles').select('id,display_name,headline,bio,years_experience,publication_status,rejection_reason')
      .eq('provider_account_id', account.provider_account_id).eq('user_id', user.id).limit(1);
    profile = profiles?.[0] ?? null;
    if (profile) {
      const { data } = await db.from('independent_services').select('id,name,category,duration_minutes,price_minor,publication_status')
        .eq('professional_profile_id', profile.id).order('created_at', { ascending: false });
      services = data ?? [];
      const [{ data: portfolioRows }, { data: verificationRows }] = await Promise.all([
        db.from('professional_portfolio_items').select('id,title,description,media_path,media_kind,visibility,moderation_status,display_order').eq('professional_profile_id', profile.id).order('display_order'),
        db.from('professional_verifications').select('id,verification_type,status,submitted_at,reviewer_note').eq('professional_profile_id', profile.id).order('created_at')
      ]);
      portfolio = await Promise.all((portfolioRows ?? []).map(async (item: any) => {
        const { data: signed } = await db.storage.from('professional-portfolio').createSignedUrl(item.media_path, 1800);
        return { ...item, signed_url: signed?.signedUrl ?? null };
      }));
      verifications = verificationRows ?? [];
    }
  }

  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <p className="eyebrow">Independent professional workspace</p>
    <h1 className="mt-2 text-3xl font-semibold">Set up your marketplace profile</h1>
    <p className="mb-7 mt-2 max-w-2xl text-sm text-muted">Create your independent account, introduce your work and build your service catalogue. Salon accounts and their bookings remain separate.</p>
    <div className="mb-5 flex flex-wrap gap-3"><Link className="btn-ghost inline-flex" href="/provider/bookings">Bookings</Link>{account && <><Link className="btn-ghost inline-flex" href="/provider/settings">Locations and availability</Link><Link className="btn-ghost inline-flex" href="/provider/billing">Billing</Link><Link className="btn-ghost inline-flex" href="/app/notifications">Notifications</Link></>}</div><IndependentProviderSetup accountId={account?.provider_account_id ?? null}
      accountName={account?.provider_accounts?.[0]?.account_name ?? ''}
      initialDeliveryMode={initialDeliveryMode}
      profile={profile} services={services} applicationProgress={applicationProgress} />
    {account && profile && <section className="mt-8"><IndependentProviderTrust accountId={account.provider_account_id} profileId={profile.id} portfolio={portfolio} verifications={verifications} /></section>}
  </main>;
}
