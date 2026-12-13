import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';
import { waitlistOfferPreferenceError } from '@/lib/salon/waitlist';

const schema=z.object({
  action:z.enum(['offer','cancel']),
  startsAt:z.string().datetime({offset:true}).optional(),
  staffId:z.string().uuid().optional(),
  note:z.string().trim().max(500).optional()
});

export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
  const g=await authed();
  if('res' in g)return g.res;
  if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can process waitlist requests.');

  const {id}=await ctx.params;
  const b=schema.safeParse(await req.json().catch(()=>null));
  if(!b.success)return fail(400,'invalid','Invalid waitlist action.');

  const db=admin();
  const {data:item,error}=await db.from('customer_waitlist')
    .select('id,branch_id,customer_id,service_id,preferred_staff_id,desired_date,time_preference,status')
    .eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
  if(error)return dbFail(error);
  if(!item)return fail(404,'not_found','Waitlist request not found.');
  if(g.s.role==='manager'&&!g.s.branchIds.includes(item.branch_id))return fail(403,'branch_forbidden','This request belongs to another branch.');

  if(b.data.action==='cancel'){
    const {data:changed,error:updateError}=await db.from('customer_waitlist')
      .update({status:'cancelled',updated_at:new Date().toISOString()})
      .eq('id',id).eq('salon_id',g.s.salonId).in('status',['waiting','offered'])
      .select('id').maybeSingle();
    if(updateError)return dbFail(updateError);
    if(!changed)return fail(409,'invalid_transition','This waitlist request has already changed or been accepted.');
    const {error:noticeError}=await db.from('notifications').insert({
      user_id:item.customer_id,salon_id:g.s.salonId,title:'Waitlist request closed',
      body:'The salon has closed your waitlist request. You can submit another request at any time.'
    });
    if(noticeError)console.error('[waitlist] cancellation notification failed:',noticeError.message);
    const {error:auditError}=await db.from('audit_logs').insert({
      actor_id:g.s.userId,salon_id:g.s.salonId,action:'waitlist.manager_cancelled',
      entity:'customer_waitlist',entity_id:id,meta:{branch_id:item.branch_id}
    });
    if(auditError)console.error('[waitlist] cancellation audit failed:',auditError.message);
    return ok({id,status:'cancelled'});
  }

  if(item.status!=='waiting')return fail(409,'invalid_transition','Only waiting requests can receive a new offer.');
  if(!b.data.startsAt)return fail(400,'invalid','Choose an offered date and time.');
  if(new Date(b.data.startsAt).getTime()<=Date.now())return fail(400,'invalid','Choose a future appointment time.');

  const preferenceError=waitlistOfferPreferenceError(item.desired_date,item.time_preference,b.data.startsAt);
  if(preferenceError==='date_preference_mismatch')return fail(409,preferenceError,'The customer requested a different date.');
  if(preferenceError==='time_preference_mismatch'){
    const range=item.time_preference==='morning'?'6 AM to noon':item.time_preference==='afternoon'?'noon to 5 PM':'5 PM to 10 PM';
    return fail(409,preferenceError,`Offer a slot in the customer's preferred window (${range}, Nairobi time).`);
  }

  const staffId=b.data.staffId??item.preferred_staff_id;
  if(!staffId)return fail(400,'stylist_required','Choose a qualified stylist for this offer.');

  const [
    {data:service,error:serviceError},
    {data:staffProfile,error:staffProfileError},
    {data:membership,error:membershipError},
    {data:serviceLink,error:serviceLinkError}
  ]=await Promise.all([
    db.from('salon_services').select('duration_min,name,branch_id,active,deleted_at')
      .eq('salon_id',g.s.salonId).eq('id',item.service_id).maybeSingle(),
    db.from('staff_profiles').select('user_id').eq('salon_id',g.s.salonId)
      .eq('branch_id',item.branch_id).eq('user_id',staffId).eq('active',true).maybeSingle(),
    db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId)
      .eq('user_id',staffId).eq('role','staff').eq('active',true).maybeSingle(),
    db.from('staff_services').select('staff_id').eq('salon_id',g.s.salonId)
      .eq('staff_id',staffId).eq('service_id',item.service_id).maybeSingle()
  ]);
  if(serviceError)return dbFail(serviceError);
  if(staffProfileError)return dbFail(staffProfileError);
  if(membershipError)return dbFail(membershipError);
  if(serviceLinkError)return dbFail(serviceLinkError);
  if(!service||!service.active||service.deleted_at||(service.branch_id&&service.branch_id!==item.branch_id))
    return fail(404,'service_not_available','This service is not offered at the selected branch.');
  if(!staffProfile||!membership||!serviceLink)
    return fail(409,'stylist_unavailable','Choose an active stylist assigned to this branch and qualified for the requested service.');

  const date=new Date(b.data.startsAt).toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'});
  const {data:slots,error:slotError}=await db.rpc('get_slots_for_salon',{
    p_salon:g.s.salonId,p_branch:item.branch_id,p_service:item.service_id,p_staff:staffId,p_date:date
  });
  if(slotError)return dbFail(slotError);
  if(!(slots??[]).some((x:any)=>new Date(x.slot).getTime()===new Date(b.data.startsAt!).getTime()))
    return fail(409,'slot_unavailable','That stylist and time are no longer available.');

  const end=new Date(new Date(b.data.startsAt).getTime()+service.duration_min*60000).toISOString();
  const expires=new Date(Date.now()+30*60000).toISOString();
  const {data:changed,error:updateError}=await db.from('customer_waitlist').update({
    status:'offered',offered_start:b.data.startsAt,offered_end:end,offered_staff_id:staffId,
    offer_expires_at:expires,updated_at:new Date().toISOString()
  }).eq('id',id).eq('salon_id',g.s.salonId).eq('status','waiting').select('id').maybeSingle();
  if(updateError)return dbFail(updateError);
  if(!changed)return fail(409,'invalid_transition','This waitlist request has already changed. Refresh the waitlist before offering another slot.');

  const {error:noticeError}=await db.from('notifications').insert({
    user_id:item.customer_id,salon_id:g.s.salonId,title:'A waitlist appointment is available',
    body:`A ${service.name} slot is available at ${new Date(b.data.startsAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})}. This offer expires in 30 minutes and is not reserved until you accept and complete the booking steps.`
  });
  if(noticeError)console.error('[waitlist] offer notification failed:',noticeError.message);
  const {error:auditError}=await db.from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:'waitlist.slot_offered',
    entity:'customer_waitlist',entity_id:id,
    meta:{starts_at:b.data.startsAt,ends_at:end,staff_id:staffId,expires_at:expires,note:b.data.note}
  });
  if(auditError)console.error('[waitlist] offer audit failed:',auditError.message);
  return ok({id,status:'offered',expiresAt:expires,notificationCreated:!noticeError});
}
