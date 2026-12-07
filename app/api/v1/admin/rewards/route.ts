import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';
export async function POST(req:Request){
 const g=await guard('policy:manage',{limit:20});if('res' in g)return g.res;
 const b=z.object({branchId:z.string().uuid().nullable().optional(),title:z.string().trim().min(3).max(100),description:z.string().trim().min(8).max(500),pointsCost:z.number().int().min(1).max(100000),stockLimit:z.number().int().min(1).max(100000).nullable().optional()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Check reward details.');
 if(b.data.branchId&&!g.s.branchIds.includes(b.data.branchId))return fail(403,'branch_forbidden','You cannot create a reward for this branch.');
 const {data,error}=await admin().from('salon_reward_catalog').insert({salon_id:g.s.salonId,branch_id:b.data.branchId??null,title:b.data.title,description:b.data.description,points_cost:b.data.pointsCost,stock_limit:b.data.stockLimit??null,created_by:g.s.userId}).select('id').single();
 if(error)return dbFail(error);
 await admin().from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'reward.created',entity:'salon_reward',entity_id:data.id,meta:b.data});
 return ok({id:data.id});
}
