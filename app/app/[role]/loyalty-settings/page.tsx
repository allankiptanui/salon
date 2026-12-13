import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { LoyaltySettingsForm } from '@/components/loyalty-settings-form';
export const dynamic='force-dynamic';
export default async function LoyaltySettings(){
 const s=await requireRole(['admin']);
 const {data}=await admin().from('salon_settings').select('key,value').eq('salon_id',s.salonId).in('key',['loyalty_points_per_100_kes','referral_reward_points','loyalty_silver_points','loyalty_gold_points','loyalty_platinum_points']);
 const m=new Map((data??[]).map((x:any)=>[x.key,x.value]));
 return <><PageHeader title="Loyalty and referral settings" description="Configure transparent customer rewards. Rewards are ledgered and tied to completed, fully paid appointments."/><LoyaltySettingsForm pointsPer100={Number(m.get('loyalty_points_per_100_kes')??1)} referralRewardPoints={Number(m.get('referral_reward_points')??100)} silverPoints={Number(m.get('loyalty_silver_points')??500)} goldPoints={Number(m.get('loyalty_gold_points')??1500)} platinumPoints={Number(m.get('loyalty_platinum_points')??5000)}/></>;
}
