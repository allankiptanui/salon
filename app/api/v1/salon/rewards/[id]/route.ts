import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can fulfil reward redemptions.');
 const {id}=await ctx.params;const b=z.object({action:z.enum(['approve','redeem','reject']),reason:z.string().trim().max(500).optional()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid redemption action.');
 const db=admin();
 const {data:r,error}=await db.from('customer_reward_redemptions').select('id,customer_id,branch_id,points_debited,status,redemption_code').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(error)return dbFail(error);if(!r)return fail(404,'not_found','Redemption not found.');
 if(g.s.role==='manager'&&(!r.branch_id||!g.s.branchIds.includes(r.branch_id)))return fail(403,'branch_forbidden','This reward belongs to another branch.');
 if(b.data.action==='approve'){
  if(r.status!=='requested')return fail(409,'invalid_transition','Only requested redemptions can be approved.');
  const {error:uError}=await db.from('customer_reward_redemptions').update({status:'approved',approved_by:g.s.userId,updated_at:new Date().toISOString()}).eq('id',id);
  if(uError)return dbFail(uError);
 }else if(b.data.action==='redeem'){
  if(r.status!=='approved')return fail(409,'invalid_transition','Only approved redemptions can be marked redeemed.');
  const {error:uError}=await db.from('customer_reward_redemptions').update({status:'redeemed',redeemed_by:g.s.userId,redeemed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id);
  if(uError)return dbFail(uError);
 }else{
  if(r.status!=='requested')return fail(409,'invalid_transition','Only requested redemptions can be rejected.');
  const {error:uError}=await db.from('customer_reward_redemptions').update({status:'rejected',updated_at:new Date().toISOString()}).eq('id',id);
  if(uError)return dbFail(uError);
  const {data:tx,error:txError}=await db.from('customer_loyalty_transactions').insert({salon_id:g.s.salonId,customer_id:r.customer_id,points:r.points_debited,source:'admin_adjustment',reference_id:r.id,description:'Points returned for rejected reward redemption'}).select('id').maybeSingle();
  if(txError)return dbFail(txError);
  if(tx){const {data:account}=await db.from('customer_loyalty_accounts').select('points_balance').eq('salon_id',g.s.salonId).eq('customer_id',r.customer_id).maybeSingle();if(account){await db.from('customer_loyalty_accounts').update({points_balance:account.points_balance+r.points_debited,updated_at:new Date().toISOString()}).eq('salon_id',g.s.salonId).eq('customer_id',r.customer_id);}else{await db.from('customer_loyalty_accounts').insert({salon_id:g.s.salonId,customer_id:r.customer_id,points_balance:r.points_debited,lifetime_points:0});}}
 }
 const status=b.data.action==='approve'?'approved':b.data.action==='redeem'?'redeemed':'rejected';
 await db.from('notifications').insert({user_id:r.customer_id,salon_id:g.s.salonId,title:'Reward redemption updated',body:status==='approved'?'Your reward request was approved. Present your code at the selected branch.':status==='redeemed'?'Your reward has been marked as collected.':'Your reward request was declined and points were returned.'});
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'reward_redemption.'+status,entity:'customer_reward_redemption',entity_id:id,meta:{reason:b.data.reason,branch_id:r.branch_id}});
 return ok({id,status});
}
