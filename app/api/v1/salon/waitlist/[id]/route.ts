import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema=z.object({action:z.enum(['offer','cancel']),startsAt:z.string().datetime({offset:true}).optional(),staffId:z.string().uuid().optional(),note:z.string().trim().max(500).optional()});
export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can process waitlist requests.');
 const {id}=await ctx.params;const b=schema.safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid waitlist action.');
 const db=admin();
 const {data:item,error}=await db.from('customer_waitlist').select('id,branch_id,customer_id,service_id,preferred_staff_id,desired_date,time_preference,status').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(error)return dbFail(error);if(!item)return fail(404,'not_found','Waitlist request not found.');
 if(g.s.role==='manager'&&!g.s.branchIds.includes(item.branch_id))return fail(403,'branch_forbidden','This request belongs to another branch.');
 if(b.data.action==='cancel'){
  const {error:updateError}=await db.from('customer_waitlist').update({status:'cancelled',updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(updateError)return dbFail(updateError);
  await db.from('notifications').insert({user_id:item.customer_id,salon_id:g.s.salonId,title:'Waitlist request closed',body:'The salon has closed your waitlist request. You can submit another request at any time.'});
  return ok({id,status:'cancelled'});
 }
 if(item.status!=='waiting')return fail(409,'invalid_transition','Only waiting requests can receive a new offer.');
 if(!b.data.startsAt)return fail(400,'invalid','Choose an offered date and time.');
 const localDate=new Date(b.data.startsAt).toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'});
 const localHour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Nairobi',hour:'2-digit',hourCycle:'h23'}).format(new Date(b.data.startsAt)));
 if(item.desired_date&&localDate!==item.desired_date)return fail(409,'date_preference_mismatch','The customer requested a different date.');
 if(item.time_preference==='morning'&&(localHour<6||localHour>=12))return fail(409,'time_preference_mismatch','Offer a morning slot between 6 AM and noon.');
 if(item.time_preference==='afternoon'&&(localHour<12||localHour>=17))return fail(409,'time_preference_mismatch','Offer an afternoon slot between noon and 5 PM.');
 if(item.time_preference==='evening'&&(localHour<17||localHour>=22))return fail(409,'time_preference_mismatch','Offer an evening slot between 5 PM and 10 PM.');
 const staffId=b.data.staffId??item.preferred_staff_id;
 if(!staffId)return fail(400,'stylist_required','Choose a qualified stylist for this offer.');
 const {data:service,error:serviceError}=await db.from('salon_services').select('duration_min,name').eq('salon_id',g.s.salonId).eq('id',item.service_id).maybeSingle();
 if(serviceError)return dbFail(serviceError);if(!service)return fail(404,'service_not_found','Service not found.');
 const date=(new Date(b.data.startsAt).toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'}));
 const {data:slots,error:slotError}=await db.rpc('get_slots_for_salon',{p_salon:g.s.salonId,p_branch:item.branch_id,p_service:item.service_id,p_staff:staffId,p_date:date});
 if(slotError)return dbFail(slotError);
 if(!(slots??[]).some((x:any)=>new Date(x.slot).getTime()===new Date(b.data.startsAt!).getTime()))return fail(409,'slot_unavailable','That stylist and time are no longer available.');
 const end=new Date(new Date(b.data.startsAt).getTime()+service.duration_min*60000).toISOString();
 const expires=new Date(Date.now()+30*60000).toISOString();
 const {error:updateError}=await db.from('customer_waitlist').update({status:'offered',offered_start:b.data.startsAt,offered_end:end,offered_staff_id:staffId,offer_expires_at:expires,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
 if(updateError)return dbFail(updateError);
 const {error:noticeError}=await db.from('notifications').insert({user_id:item.customer_id,salon_id:g.s.salonId,title:'A waitlist appointment is available',body:`A ${service.name} slot is available at ${new Date(b.data.startsAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})}. This offer expires in 30 minutes and is not reserved until you accept and complete the booking steps.`});
 if(noticeError)return dbFail(noticeError);
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'waitlist.slot_offered',entity:'customer_waitlist',entity_id:id,meta:{starts_at:b.data.startsAt,ends_at:end,staff_id:staffId,expires_at:expires,note:b.data.note}});
 return ok({id,status:'offered',expiresAt:expires});
}
