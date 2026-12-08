import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { authed, fail, ok, dbFail } from '@/lib/api';

export async function POST(req:Request) {
 const g=await authed(20);if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Customer access required.');
 const body=z.object({requestId:z.string().uuid(),accept:z.boolean()}).safeParse(await req.json().catch(()=>null));
 if(!body.success)return fail(400,'invalid','Choose accept or decline.');
 const db=admin();
 const {data:r,error}=await db.from('customer_family_link_requests').select('id,family_member_id,guardian_user_id,status')
  .eq('id',body.data.requestId).eq('salon_id',g.s.salonId).eq('target_customer_id',g.s.userId).eq('status','pending').maybeSingle();
 if(error)return dbFail(error);if(!r)return fail(404,'request_not_found','This link request is no longer available.');
 const {data:member,error:memberError}=await db.from('customer_family_members').select('id,guardian_user_id')
  .eq('id',r.family_member_id).eq('salon_id',g.s.salonId).eq('guardian_user_id',r.guardian_user_id).eq('active',true).maybeSingle();
 if(memberError)return dbFail(memberError);if(!member)return fail(404,'family_profile_not_found','The family profile is no longer active.');
 const now=new Date().toISOString();
 const {error:updateError}=await db.from('customer_family_link_requests').update({status:body.data.accept?'accepted':'declined',decided_at:now})
  .eq('id',r.id).eq('status','pending');
 if(updateError)return dbFail(updateError);
 const {error:memberUpdateError}=await db.from('customer_family_members').update({
  linked_customer_id:body.data.accept?g.s.userId:null,link_status:body.data.accept?'verified':'declined',
  link_verified_at:body.data.accept?now:null,updated_at:now
 }).eq('id',member.id).eq('salon_id',g.s.salonId);
 if(memberUpdateError)return dbFail(memberUpdateError);
 await db.from('notifications').insert({user_id:r.guardian_user_id,salon_id:g.s.salonId,
  title:body.data.accept?'Family account link verified':'Family account link declined',
  body:body.data.accept?'The family member accepted the link to their existing customer account.':'The family member declined the account link request.'});
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,
  action:body.data.accept?'customer.family_link_accepted':'customer.family_link_declined',
  entity:'customer_family_member',entity_id:member.id,meta:{request_id:r.id}});
 return ok({status:body.data.accept?'accepted':'declined'});
}
