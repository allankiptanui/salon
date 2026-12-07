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
 const {data:appointmentId,error:bookingError}=await db.rpc('accept_waitlist_offer_for_salon',{p_customer:g.s.userId,p_salon:g.s.salonId,p_waitlist:id});
 if(bookingError){
  const message=String(bookingError.message??'');
  const expired=message.includes('offer_expired');
  await db.from('customer_waitlist').update(expired?{status:'expired',updated_at:new Date().toISOString()}:{status:'waiting',offered_start:null,offered_end:null,offered_staff_id:null,offer_expires_at:null,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  await db.from('notifications').insert({user_id:g.s.userId,salon_id:g.s.salonId,title:expired?'Waitlist offer expired':'Waitlist slot was taken',body:expired?'This waitlist offer expired. Join the waitlist again for another opening.':'That opening is no longer available. Your waitlist request is active again and the salon can offer another time.'});
  return fail(expired?410:409,expired?'offer_expired':'slot_unavailable',expired?'This waitlist offer has expired.':'That slot is no longer available. Your waitlist request is active again.');
 }
 return ok({appointmentId,status:'booked_pending_deposit'});
}
