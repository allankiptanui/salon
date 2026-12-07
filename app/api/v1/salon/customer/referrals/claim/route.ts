import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function POST(req:Request){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can claim a referral code.');
 const b=z.object({code:z.string().trim().min(4).max(40)}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Enter a valid referral code.');
 const db=admin();const code=b.data.code.toUpperCase();
 const {data:ref,error:refError}=await db.from('customer_referral_codes').select('customer_id').eq('salon_id',g.s.salonId).eq('code',code).eq('active',true).maybeSingle();
 if(refError)return dbFail(refError);if(!ref)return fail(404,'invalid_code','Referral code not found or inactive.');
 if(ref.customer_id===g.s.userId)return fail(400,'self_referral','You cannot use your own referral code.');
 const {count:completedCount,error:completedError}=await db.from('appointments').select('id',{count:'exact',head:true}).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).eq('status','completed');
 if(completedError)return dbFail(completedError);if((completedCount??0)>0)return fail(409,'not_eligible','Referral codes must be claimed before your first completed salon appointment.');
 const {data:existing,error:existingError}=await db.from('customer_referrals').select('id').eq('salon_id',g.s.salonId).eq('referred_customer_id',g.s.userId).maybeSingle();
 if(existingError)return dbFail(existingError);if(existing)return fail(409,'already_referred','A referral code has already been claimed on this account.');
 const {data:setting}=await db.from('salon_settings').select('value').eq('salon_id',g.s.salonId).eq('key','referral_reward_points').maybeSingle();
 const reward=Math.max(1,Math.min(10000,Number.parseInt(setting?.value??'100',10)||100));
 const {data:row,error}=await db.from('customer_referrals').insert({salon_id:g.s.salonId,referrer_id:ref.customer_id,referred_customer_id:g.s.userId,referral_code:code,reward_points:reward}).select('id').single();
 if(error)return dbFail(error);
 const {error:noticeError}=await db.from('notifications').insert({user_id:ref.customer_id,salon_id:g.s.salonId,title:'A friend used your referral code',body:'Your referral is registered. Rewards are issued only after their first qualifying completed and fully paid appointment.'});
 if(noticeError)console.error('[referrals] referrer notification failed:',noticeError.message);
 return ok({id:row.id,status:'pending',rewardPoints:reward});
}
