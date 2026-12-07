import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { RewardsMarketplace } from '@/components/rewards-marketplace';
export const dynamic='force-dynamic';
export default async function CustomerRewards(){
 const s=await requireRole(['customer']);
 const {data:branches}=await admin().from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name');
 return <><PageHeader title="Rewards marketplace" description="Redeem points earned from completed, fully paid salon appointments."/><RewardsMarketplace branches={branches??[]}/></>;
}
