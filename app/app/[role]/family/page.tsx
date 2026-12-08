import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CustomerFamilyManager } from '@/components/customer-family-manager';
import { FamilyAccountLinks } from '@/components/family-account-links';

export const dynamic = 'force-dynamic';

export default async function FamilyPage() {
  const session = await requireRole(['customer']);
  const { data, error } = await admin().from('customer_family_members')
    .select('id,display_name,date_of_birth,relationship,guardian_consent_at')
    .eq('salon_id', session.salonId).eq('guardian_user_id', session.userId)
    .eq('active', true).order('created_at', { ascending: true });
  if (error) {
    console.error('[customer-family] load failed:', error.message);
    return <><PageHeader title="Family profiles" description="Manage the people you book salon services for." /><p role="alert" className="card text-sm text-danger">Family profiles could not be loaded. Refresh or contact support.</p></>;
  }
  const { data: linkRequests, error: linkError } = await admin().from('customer_family_link_requests')
    .select('id,family_member_id,guardian_user_id,created_at')
    .eq('salon_id',session.salonId).eq('target_customer_id',session.userId).eq('status','pending')
    .order('created_at',{ascending:false}).limit(50);
  const guardianIds=[...new Set((linkRequests??[]).map((x:any)=>x.guardian_user_id))];
  const {data:guardians}=guardianIds.length?await admin().from('profiles').select('id,full_name').in('id',guardianIds):{data:[]};
  const guardianNames=new Map((guardians??[]).map((x:any)=>[x.id,x.full_name??'A customer']));
  const inbox=(linkRequests??[]).map((x:any)=>({...x,requester_name:guardianNames.get(x.guardian_user_id)??'A customer'}));
  if(linkError) console.error('[customer-family-links] inbox failed:',linkError.message);
  return <>
    <PageHeader title="Family profiles" description="Save children and dependants once, then use their details when making appointments." />
    <CustomerFamilyManager initialMembers={data ?? []} />
    <FamilyAccountLinks members={(data??[]).map((m:any)=>({id:m.id,name:m.display_name}))} incoming={inbox} />
  </>;
}
