import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can fulfil reward redemptions.');
 const {id}=await ctx.params; if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid redemption.');
 const b=z.object({action:z.enum(['approve','redeem','reject']),reason:z.string().trim().max(500).optional()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid redemption action.');
 const {data,error}=await admin().rpc('review_customer_reward_redemption_for_salon',{
  p_actor:g.s.userId,p_salon:g.s.salonId,p_redemption:id,p_action:b.data.action,p_reason:b.data.reason??null
 });
 if(error)return dbFail(error);
 return ok({id,status:data});
}
