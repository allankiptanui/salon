import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { IndependentProviderSettings } from '@/components/independent-provider-settings';

export const metadata: Metadata = { title: 'Independent provider settings' };
export const dynamic = 'force-dynamic';

export default async function ProviderSettingsPage() {
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/login?next=/provider/setup');
  const {data:memberships,error:membershipError}=await db.from('provider_account_memberships')
    .select('provider_account_id,role,provider_accounts!inner(id,provider_type,status)')
    .eq('user_id',user.id).eq('active',true);
  if(membershipError)return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider settings</h1><p role="alert" className="card mt-5 text-sm text-danger">Provider access could not be loaded.</p></main>;
  const account=(memberships??[]).find((m:any)=>m.provider_accounts?.[0]?.provider_type==='independent'&&m.provider_accounts?.[0]?.status==='active');
  if(!account)redirect('/provider/setup');
  const accountId=account.provider_account_id;
  const canManageProviderSettings=['owner','admin','manager'].includes(account.role);
  const settingsQuery=canManageProviderSettings
    ? db.rpc('get_independent_provider_location_settings',{p_provider_account_id:accountId})
    : Promise.resolve({data:null});
  const [{data:profiles},{data:regions},{data:settings},{data:rules},{data:exceptions},{data:timeOff}]=await Promise.all([
    db.from('professional_profiles').select('id,timezone').eq('provider_account_id',accountId).eq('user_id',user.id).limit(1),
    db.from('geo_regions').select('id,name,region_type').eq('country_code','KE').eq('active',true).order('sort_order'),
    settingsQuery,
    db.from('professional_availability_rules').select('id,weekday,start_time,end_time,active').eq('provider_account_id',accountId).order('weekday').order('start_time'),
    db.from('professional_availability_exceptions').select('id,exception_date,exception_type,start_time,end_time,reason').eq('provider_account_id',accountId).order('exception_date'),
    db.from('professional_time_off').select('id,starts_at,ends_at,reason,status').eq('provider_account_id',accountId).order('starts_at',{ascending:false})
  ]);
  const profileId=profiles?.[0]?.id;
  const timezone=profiles?.[0]?.timezone??'Africa/Nairobi';
  if(!profileId)redirect('/provider/setup');
  const initialSettings=settings??{locations:[],service_areas:[],services:[]};
  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <p className="eyebrow">Independent professional workspace</p>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="mt-2 text-3xl font-semibold">Locations and availability</h1><div className="flex flex-wrap gap-2"><Link className="btn-ghost" href="/provider/billing">Billing</Link><Link className="btn-ghost" href="/app/notifications">Notifications</Link></div></div>
    <p className="mb-7 mt-2 max-w-2xl text-sm text-muted">{canManageProviderSettings ? "Configure shared locations, mobile service coverage, delivery options and your personal availability." : "Manage your personal availability and time off. Shared locations and delivery settings are managed by the provider owner, administrator or manager."}</p>
    <IndependentProviderSettings accountId={accountId} profileId={profileId} timezone={timezone} regions={regions??[]} initialSettings={initialSettings} initialRules={rules??[]} initialExceptions={exceptions??[]} initialTimeOff={timeOff??[]} canManageProviderSettings={canManageProviderSettings} />
  </main>;
}
