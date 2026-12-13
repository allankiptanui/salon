import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function GET(){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Customer rewards are only available to customers.');
 const db=admin();
 const [{data:rewards,error:rewardError},{data:account},{data:redemptions,error:redemptionError}]=await Promise.all([
  db.from('salon_reward_catalog').select('id,branch_id,title,description,points_cost,stock_limit,redeemed_count').eq('salon_id',g.s.salonId).eq('active',true).order('points_cost'),
  db.from('customer_loyalty_accounts').select('points_balance').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle(),
  db.from('customer_reward_redemptions').select('id,reward_id,branch_id,points_debited,status,redemption_code,created_at,salon_reward_catalog(title)').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).order('created_at',{ascending:false}).limit(50)
 ]);
 if(rewardError||redemptionError)return dbFail(rewardError??redemptionError);
 return ok({balance:account?.points_balance??0,rewards:rewards??[],redemptions:redemptions??[]});
}
export async function POST(req:Request){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can redeem rewards.');
 const b=z.object({rewardId:z.string().uuid(),branchId:z.string().uuid()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Choose a reward and collection branch.');
 if(!g.s.branchIds.includes(b.data.branchId))return fail(403,'branch_forbidden','Choose an authorised salon branch.');
 const db=admin();
 const {data,error}=await db.rpc('redeem_customer_reward_for_salon',{p_customer:g.s.userId,p_salon:g.s.salonId,p_reward:b.data.rewardId});
 if(error)return dbFail(error);
 const {error:updateError}=await db.from('customer_reward_redemptions').update({branch_id:b.data.branchId}).eq('id',data).eq('salon_id',g.s.salonId);
 if(updateError)return dbFail(updateError);
 const {data:assignments}=await db.from('salon_branch_assignments').select('user_id').eq('salon_id',g.s.salonId).eq('branch_id',b.data.branchId).eq('active',true);
 const ids=(assignments??[]).map((x:any)=>x.user_id);
 const {data:managers}=ids.length?await db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId).eq('role','manager').eq('active',true).in('user_id',ids):{data:[] as any[]};
 if(managers?.length)await db.from('notifications').insert(managers.map((x:any)=>({user_id:x.user_id,salon_id:g.s.salonId,title:'Customer reward redemption requested',body:'A customer submitted a reward redemption for your branch.'})));
 return ok({id:data,status:'requested'});
}
