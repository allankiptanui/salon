import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { authed, fail, ok, dbFail } from '@/lib/api';

export async function POST(req: Request) {
  const g=await authed(15); if('res' in g) return g.res;
  if(g.s.role!=='customer') return fail(403,'forbidden','Only customers can request a verified family account link.');
  const body=z.object({familyMemberId:z.string().uuid(),targetEmail:z.string().trim().email().max(254)}).safeParse(await req.json().catch(()=>null));
  if(!body.success) return fail(400,'invalid','Enter the account email and choose a family profile.');
  const db=admin();
  const {data:member,error:memberError}=await db.from('customer_family_members')
    .select('id,display_name').eq('id',body.data.familyMemberId).eq('salon_id',g.s.salonId)
    .eq('guardian_user_id',g.s.userId).eq('active',true).maybeSingle();
  if(memberError)return dbFail(memberError);
  if(!member)return fail(404,'family_member_not_found','Family profile not found.');
  const {data:target,error:targetError}=await db.from('profiles').select('id')
    .eq('email',body.data.targetEmail.toLowerCase()).is('deleted_at',null).is('suspended_at',null).maybeSingle();
  if(targetError)return dbFail(targetError);
  // The response does not disclose whether the supplied email belongs to an account.
  if(!target||target.id===g.s.userId)return ok({status:'submitted'});
  const {data:customer,error:customerError}=await db.from('salon_customers').select('customer_id')
    .eq('salon_id',g.s.salonId).eq('customer_id',target.id).eq('active',true).maybeSingle();
  if(customerError)return dbFail(customerError);
  if(!customer)return ok({status:'submitted'});
  const {data:request,error}=await db.from('customer_family_link_requests').insert({
    salon_id:g.s.salonId,family_member_id:member.id,guardian_user_id:g.s.userId,target_customer_id:target.id
  }).select('id').single();
  if(error&&error.code!=='23505')return dbFail(error);
  const requestId=request?.id;
  await db.from('customer_family_members').update({link_status:'pending'}).eq('id',member.id).eq('salon_id',g.s.salonId);
  if(requestId) await db.from('notifications').insert({user_id:target.id,salon_id:g.s.salonId,
    title:'Family profile link request',body:'A salon customer has asked to link a family profile to your account. Review and accept or decline from Family profiles.'});
  await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,
    action:'customer.family_link_requested',entity:'customer_family_member',entity_id:member.id,
    meta:{request_id:requestId??null}});
  return ok({status:'submitted'});
}

export async function GET() {
  const g=await authed(30); if('res' in g) return g.res;
  if(g.s.role!=='customer') return fail(403,'forbidden','Customer access required.');
  const {data,error}=await admin().from('customer_family_link_requests')
    .select('id,family_member_id,guardian_user_id,target_customer_id,status,created_at')
    .eq('salon_id',g.s.salonId).eq('target_customer_id',g.s.userId).eq('status','pending')
    .order('created_at',{ascending:false}).limit(50);
  if(error)return dbFail(error);
  const ids=[...new Set((data??[]).map((x:any)=>x.guardian_user_id))];
  const {data:profiles}=ids.length?await admin().from('profiles').select('id,full_name').in('id',ids):{data:[]};
  const names=new Map((profiles??[]).map((p:any)=>[p.id,p.full_name??'A customer']));
  return ok((data??[]).map((x:any)=>({...x,requester_name:names.get(x.guardian_user_id)??'A customer'})));
}
