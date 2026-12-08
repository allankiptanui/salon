import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

export async function PATCH(req:Request) {
 const g=await guard('user:manage',{limit:20});if('res' in g)return g.res;
 if(g.s.authority!=='owner')return fail(403,'authority_required','Only the salon owner can globally suspend or restore an account.');
 const body=z.object({userId:z.string().uuid(),suspended:z.boolean(),reason:z.string().trim().min(8).max(1000)}).safeParse(await req.json().catch(()=>null));
 if(!body.success)return fail(400,'invalid','Provide an account and a reason of at least eight characters.');
 if(body.data.userId===g.s.userId)return fail(409,'cannot_suspend_self','The owner cannot globally suspend their own account.');
 const db=admin();
 const [{data:target,error:targetError},{data:membership,error:membershipError}]=await Promise.all([
  db.from('profiles').select('id,suspended_at').eq('id',body.data.userId).is('deleted_at',null).maybeSingle(),
  db.from('salon_memberships').select('role').eq('salon_id',g.s.salonId).eq('user_id',body.data.userId).eq('active',true).maybeSingle()
 ]);
 if(targetError||membershipError)return dbFail(targetError??membershipError);
 if(!target)return fail(404,'not_found','Account not found.');
 if(membership?.role==='owner')return fail(403,'owner_protected','The owner account cannot be globally suspended from this workflow.');
 const now=new Date().toISOString();
 const {error:updateError}=await db.from('profiles').update({
  suspended_at:body.data.suspended?now:null,
  global_suspension_reason:body.data.suspended?body.data.reason:null,
  global_suspended_by:body.data.suspended?g.s.userId:null
 }).eq('id',target.id);
 if(updateError)return dbFail(updateError);
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,
  action:body.data.suspended?'account.global_suspended':'account.global_restored',entity:'profile',entity_id:target.id,
  meta:{reason:body.data.reason,previously_suspended:Boolean(target.suspended_at)}});
 return ok({userId:target.id,suspended:body.data.suspended});
}
