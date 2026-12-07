import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';
export async function PUT(req:Request){
 const g=await guard('policy:manage',{limit:10});if('res' in g)return g.res;
 const b=z.object({pointsPer100:z.number().int().min(0).max(100),referralRewardPoints:z.number().int().min(1).max(10000)}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Enter valid loyalty and referral reward settings.');
 const now=new Date().toISOString();
 const rows=[
  {salon_id:g.s.salonId,key:'loyalty_points_per_100_kes',value:String(b.data.pointsPer100),updated_by:g.s.userId,updated_at:now},
  {salon_id:g.s.salonId,key:'referral_reward_points',value:String(b.data.referralRewardPoints),updated_by:g.s.userId,updated_at:now}
 ];
 const {error}=await admin().from('salon_settings').upsert(rows,{onConflict:'salon_id,key'});if(error)return dbFail(error);
 await admin().from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'loyalty.policy_updated',entity:'salon_settings',entity_id:g.s.salonId,meta:b.data});
 return ok({saved:true});
}
