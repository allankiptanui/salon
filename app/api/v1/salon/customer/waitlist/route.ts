import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema=z.object({branchId:z.string().uuid(),serviceId:z.string().uuid(),preferredStaffId:z.string().uuid().optional(),desiredDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),timePreference:z.enum(['morning','afternoon','evening','any']).default('any'),note:z.string().trim().max(500).optional()});
export async function GET(){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can view their waitlist.');
 const db=admin();
 const {data:expired}=await db.from('customer_waitlist').update({status:'expired',updated_at:new Date().toISOString()}).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).eq('status','offered').lte('offer_expires_at',new Date().toISOString()).select('id');
 if(expired?.length)await db.from('notifications').insert({user_id:g.s.userId,salon_id:g.s.salonId,title:'Waitlist offer expired',body:'A waitlist offer expired. You can join the waitlist again for another opening.'});
 const {data,error}=await db.from('customer_waitlist').select('id,branch_id,service_id,preferred_staff_id,desired_date,time_preference,status,offered_start,offered_end,offered_staff_id,offer_expires_at,created_at,salon_services!customer_waitlist_service_id_fkey(name),salon_branches!customer_waitlist_branch_id_fkey(name)').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).order('created_at',{ascending:false}).limit(50);
 if(error)return dbFail(error);return ok(data??[]);
}
export async function POST(req:Request){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can join the waitlist.');
 const b=schema.safeParse(await req.json().catch(()=>null));if(!b.success)return fail(400,'invalid','Choose a branch and service.');
 const db=admin();
 if(!g.s.branchIds.includes(b.data.branchId))return fail(403,'branch_forbidden','Choose one of your salon branches.');
 const {data:service,error:serviceError}=await db.from('salon_services').select('id,branch_id').eq('salon_id',g.s.salonId).eq('id',b.data.serviceId).eq('active',true).is('deleted_at',null).maybeSingle();
 if(serviceError)return dbFail(serviceError);if(!service||(service.branch_id&&service.branch_id!==b.data.branchId))return fail(400,'invalid_service','Service is not available at this branch.');
 if(b.data.preferredStaffId){
  const [
   {data:staffProfile,error:staffProfileError},
   {data:membership,error:membershipError},
   {data:link,error:linkError}
  ]=await Promise.all([
   db.from('staff_profiles').select('user_id').eq('salon_id',g.s.salonId).eq('branch_id',b.data.branchId)
    .eq('user_id',b.data.preferredStaffId).eq('active',true).maybeSingle(),
   db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId)
    .eq('user_id',b.data.preferredStaffId).eq('role','staff').eq('active',true).maybeSingle(),
   db.from('staff_services').select('staff_id').eq('salon_id',g.s.salonId)
    .eq('staff_id',b.data.preferredStaffId).eq('service_id',b.data.serviceId).maybeSingle()
  ]);
  if(staffProfileError)return dbFail(staffProfileError);
  if(membershipError)return dbFail(membershipError);
  if(linkError)return dbFail(linkError);
  if(!staffProfile||!membership||!link)return fail(400,'invalid_stylist','Choose an active stylist assigned to this branch and qualified for this service.');
 }
 const {data:item,error}=await db.from('customer_waitlist').insert({
  salon_id:g.s.salonId,branch_id:b.data.branchId,customer_id:g.s.userId,service_id:b.data.serviceId,
  preferred_staff_id:b.data.preferredStaffId??null,desired_date:b.data.desiredDate??null,time_preference:b.data.timePreference,
  customer_note:b.data.note??null
 }).select('id').single();
 if(error)return dbFail(error);
 const {data:assignments}=await db.from('salon_branch_assignments').select('user_id').eq('salon_id',g.s.salonId).eq('branch_id',b.data.branchId).eq('active',true);
 const ids=(assignments??[]).map((x:any)=>x.user_id);
 const {data:managers}=ids.length?await db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId).eq('role','manager').eq('active',true).in('user_id',ids):{data:[] as any[]};
 if(managers?.length){const {error:nError}=await db.from('notifications').insert(managers.map((x:any)=>({user_id:x.user_id,salon_id:g.s.salonId,title:'New customer waitlist request',body:'A customer joined the waitlist for a service at your branch.'})));if(nError)console.error('[waitlist] manager notification failed:',nError.message);}
 return ok({id:item.id,status:'waiting'});
}

export async function DELETE(req:Request){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can cancel their waitlist requests.');
 const b=z.object({id:z.string().uuid()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid waitlist request.');
 const db=admin();
 const {data:item,error}=await db.from('customer_waitlist').select('id,branch_id,status').eq('id',b.data.id).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle();
 if(error)return dbFail(error);if(!item)return fail(404,'not_found','Waitlist request not found.');
 if(!['waiting','offered'].includes(item.status))return fail(409,'invalid_transition','This waitlist request can no longer be cancelled.');
 const {data:changed,error:updateError}=await db.from('customer_waitlist').update({status:'cancelled',updated_at:new Date().toISOString()})
  .eq('id',item.id).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId)
  .in('status',['waiting','offered']).select('id').maybeSingle();
 if(updateError)return dbFail(updateError);
 if(!changed)return fail(409,'invalid_transition','This waitlist request has already been accepted or changed.');
 const {error:auditError}=await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'waitlist.customer_cancelled',entity:'customer_waitlist',entity_id:item.id,meta:{branch_id:item.branch_id}});
 if(auditError)console.error('[waitlist] customer cancellation audit failed:',auditError.message);
 return ok({id:item.id,status:'cancelled'});
}
