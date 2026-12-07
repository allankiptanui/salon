import { randomUUID } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function POST(_req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only the customer who owns the waitlist request can accept it.');
 const {id}=await ctx.params;const db=admin();
 const {data:item,error}=await db.from('customer_waitlist').select('id,branch_id,customer_id,service_id,offered_staff_id,offered_start,offer_expires_at,status').eq('id',id).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle();
 if(error)return dbFail(error);if(!item)return fail(404,'not_found','Waitlist offer not found.');
 if(item.status!=='offered'||!item.offered_start||!item.offered_staff_id)return fail(409,'invalid_offer','There is no active offer for this request.');
 if(!item.offer_expires_at||new Date(item.offer_expires_at).getTime()<=Date.now()){
  await db.from('customer_waitlist').update({status:'expired',updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  return fail(410,'offer_expired','This waitlist offer has expired. Join the waitlist again for another opening.');
 }
 const {data:appointmentId,error:bookingError}=await db.rpc('book_appointment_for_salon',{
  p_salon:g.s.salonId,p_branch:item.branch_id,p_customer:g.s.userId,p_service:item.service_id,
  p_staff:item.offered_staff_id,p_start:item.offered_start,p_notes:'Accepted from salon waitlist offer',p_key:'waitlist-'+id+'-'+randomUUID()
 });
 if(bookingError){
  await db.from('customer_waitlist').update({status:'waiting',offered_start:null,offered_end:null,offered_staff_id:null,offer_expires_at:null,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  await db.from('notifications').insert({user_id:g.s.userId,salon_id:g.s.salonId,title:'Waitlist slot was taken',body:'That opening is no longer available. Your waitlist request is active again and the salon can offer another time.'});
  return dbFail(bookingError);
 }
 const {error:updateError}=await db.from('customer_waitlist').update({status:'booked',appointment_id:appointmentId,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
 if(updateError)return dbFail(updateError);
 return ok({appointmentId,status:'booked_pending_deposit'});
}
