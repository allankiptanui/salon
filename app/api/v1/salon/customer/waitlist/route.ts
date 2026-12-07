import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema=z.object({branchId:z.string().uuid(),serviceId:z.string().uuid(),preferredStaffId:z.string().uuid().optional(),desiredDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),timePreference:z.enum(['morning','afternoon','evening','any']).default('any'),note:z.string().trim().max(500).optional()});
export async function GET(){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can view their waitlist.');
 const {data,error}=await admin().from('customer_waitlist').select('id,branch_id,service_id,preferred_staff_id,desired_date,time_preference,status,offered_start,offered_end,offered_staff_id,offer_expires_at,created_at,salon_services!customer_waitlist_service_id_fkey(name),salon_branches!customer_waitlist_branch_id_fkey(name)').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).order('created_at',{ascending:false}).limit(50);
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
  const {data:link,error:linkError}=await db.from('staff_services').select('staff_id').eq('salon_id',g.s.salonId).eq('staff_id',b.data.preferredStaffId).eq('service_id',b.data.serviceId).maybeSingle();
  if(linkError)return dbFail(linkError);if(!link)return fail(400,'invalid_stylist','The preferred stylist does not offer this service.');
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
