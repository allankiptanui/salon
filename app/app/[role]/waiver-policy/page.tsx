import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { DepositWaiverPolicyForm } from '@/components/deposit-waiver-policy-form';

export const dynamic='force-dynamic';
export default async function DepositWaiverPolicy(){
 const s=await requireRole(['admin']);
 const {data}=await admin().from('salon_settings').select('key,value').eq('salon_id',s.salonId).in('key',['deposit_waiver_enabled','deposit_waiver_loyalty_min_visits']);
 const settings=new Map((data??[]).map((x:any)=>[x.key,x.value]));
 return <><PageHeader title="Deposit waiver policy" description="Configure when managers may waive the deposit and what evidence qualifies a customer."/><DepositWaiverPolicyForm enabled={String(settings.get('deposit_waiver_enabled')??'1')==='1'} loyaltyMinVisits={Number(settings.get('deposit_waiver_loyalty_min_visits')??5)}/></>;
}
