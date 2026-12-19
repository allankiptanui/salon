import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { IndependentProviderBookings } from '@/components/independent-provider-bookings';

export const metadata:Metadata={title:'Independent provider bookings'};
export const dynamic='force-dynamic';

export default async function ProviderBookingsPage(){
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/login?next=/provider/bookings');
  const {data:memberships,error:membershipError}=await db.from('provider_account_memberships')
    .select('provider_account_id,provider_accounts!inner(account_name,provider_type,status)')
    .eq('user_id',user.id).eq('active',true);
  if(membershipError)return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider bookings</h1><p role="alert" className="card mt-5 text-sm text-danger">Provider access could not be loaded. Please refresh or contact support.</p></main>;
  const account=(memberships??[]).find((m:any)=>m.provider_accounts?.[0]?.provider_type==='independent'&&m.provider_accounts?.[0]?.status==='active');
  if(!account){
    const {count:salonMembershipCount,error:salonMembershipError}=await db.from('salon_memberships')
      .select('id',{count:'exact',head:true}).eq('user_id',user.id).eq('active',true);
    const isSalonEmployee=!salonMembershipError&&(salonMembershipCount??0)>0;
    return <main className="mx-auto max-w-5xl px-4 py-10"><p className="eyebrow">Provider workspace</p><h1 className="mt-2 text-3xl font-semibold">Provider bookings</h1><div className="card mt-6"><h2 className="font-semibold">{isSalonEmployee?'Your salon bookings are managed separately':'No active independent provider account'}</h2><p className="mt-2 text-sm text-muted">{isSalonEmployee?'Your stylist role and appointments at the salon remain in the salon workspace. You do not need an independent provider account for salon employment. If you also accept private bookings outside the salon, you can create a separate independent provider account.':'Create or activate an independent professional account before managing marketplace bookings.'}</p><div className="mt-4 flex flex-wrap gap-3">{isSalonEmployee&&<Link className="btn-ghost inline-flex" href="/app">Open salon workspace</Link>}<Link className="btn inline-flex" href="/provider/setup">{isSalonEmployee?'Set up separate independent work':'Set up independent provider account'}</Link></div></div></main>;
  }
  const {data,error}=await db.rpc('get_independent_provider_bookings',{p_provider_account_id:account.provider_account_id,p_status:null,p_from:null,p_to:null,p_professional_profile_id:null,p_limit:100,p_offset:0});
  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6"><p className="eyebrow">{account.provider_accounts?.[0]?.account_name ?? 'Independent professional'}</p><h1 className="mt-2 text-3xl font-semibold">Provider bookings</h1><p className="mb-7 mt-2 text-sm text-muted">Review requests, accept or decline bookings, and update service progress.</p><p className="mb-5"><Link className="btn-ghost inline-flex" href="/provider/setup">Manage professional profile and services</Link></p>{error?<p role="alert" className="card text-sm text-danger">Bookings could not be loaded. Check your provider membership and try again.</p>:<IndependentProviderBookings accountId={account.provider_account_id} initial={data??[]}/>}</main>;
}
