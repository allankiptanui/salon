import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

export async function PUT(req:Request){
 const g=await guard('policy:manage',{limit:10});if('res' in g)return g.res;
 const b=z.object({enabled:z.boolean(),loyaltyMinVisits:z.number().int().min(1).max(50)}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Choose a valid waiver policy configuration.');
 const values=[
  {salon_id:g.s.salonId,key:'deposit_waiver_enabled',value:b.data.enabled?'1':'0',updated_by:g.s.userId,updated_at:new Date().toISOString()},
  {salon_id:g.s.salonId,key:'deposit_waiver_loyalty_min_visits',value:String(b.data.loyaltyMinVisits),updated_by:g.s.userId,updated_at:new Date().toISOString()}
 ];
 const {error}=await admin().from('salon_settings').upsert(values,{onConflict:'salon_id,key'});
 if(error)return dbFail(error);
 await admin().from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'deposit_waiver.policy_updated',entity:'salon_settings',entity_id:g.s.salonId,meta:b.data});
 return ok({saved:true});
}
