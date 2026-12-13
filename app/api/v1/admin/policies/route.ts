import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

const schema=z.object({
 policyKey:z.enum(['booking','deposits','cancellations_refunds','no_show','privacy_notice','data_retention','customer_communications','marketing_consent','tips','staff_hours_overtime','commissions','complaints','promotions_referrals','cookie_notice','incident_response']),
 title:z.string().trim().min(3).max(120),
 content:z.string().min(20).max(20000),
 publish:z.boolean().default(false),
 effectiveFrom:z.string().datetime({offset:true}).optional()
});
export async function POST(req:Request){
 const g=await guard('policy:manage',{limit:10});if('res' in g)return g.res;
 const b=schema.safeParse(await req.json().catch(()=>null));if(!b.success)return fail(400,'invalid','Check the policy title and content.');
 const {data,error}=await admin().rpc('save_salon_policy_for_salon',{
  p_actor:g.s.userId,p_salon:g.s.salonId,p_policy_key:b.data.policyKey,p_title:b.data.title,p_content:b.data.content,
  p_publish:b.data.publish,p_effective_from:b.data.effectiveFrom??new Date().toISOString()
 });
 if(error)return dbFail(error);
 return ok({id:data,status:b.data.publish?'published':'draft'});
}
