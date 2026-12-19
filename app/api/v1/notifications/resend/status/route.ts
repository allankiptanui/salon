import {admin} from '@/lib/supabase/admin';
import {fail,ok} from '@/lib/api';
import {verifyResendWebhookSignature} from '@/lib/notifications/resend-webhook';

export const runtime='nodejs';

export async function POST(req:Request){
 const secret=process.env.RESEND_WEBHOOK_SECRET;
 if(!secret)return fail(503,'webhook_not_configured','Resend webhook verification is not configured.');
 const payload=await req.text();
 const headers={
  id:req.headers.get('svix-id'),
  timestamp:req.headers.get('svix-timestamp'),
  signature:req.headers.get('svix-signature')
 };
 if(!verifyResendWebhookSignature(payload,headers,secret))return fail(401,'invalid_signature','Invalid or expired provider signature.');
 let event:any;
 try{event=JSON.parse(payload);}catch{return fail(400,'invalid_payload','Invalid webhook payload.');}
 const emailId=event?.data?.email_id;
 const eventType=event?.type;
 if(typeof emailId!=='string'||typeof eventType!=='string')return fail(400,'invalid_payload','Missing email event reference.');
 const db=admin();
 if(eventType==='email.delivery_delayed'){
  const [{error},{error:guestError},{error:independentError}]=await Promise.all([
   db.from('notification_delivery_jobs').update({last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('guest_notification_delivery_jobs').update({last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('independent_notification_delivery_jobs').update({last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').eq('status','sent')
  ]);
  if(error||guestError||independentError)return fail(500,'webhook_update_failed','Could not record the provider delay.');
  return ok({received:true,event:eventType});
 }
 if(eventType==='email.delivered'){
  const patch={status:'delivered',delivered_at:new Date().toISOString(),last_error:null,locked_at:null,updated_at:new Date().toISOString()};
  const [{error},{error:guestError},{error:independentError}]=await Promise.all([
   db.from('notification_delivery_jobs').update(patch).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('guest_notification_delivery_jobs').update(patch).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','failed']),
   db.from('independent_notification_delivery_jobs').update(patch).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','failed'])
  ]);
  if(error||guestError||independentError)return fail(500,'webhook_update_failed','Could not record email delivery.');
  return ok({received:true,event:eventType});
 }
 if(['email.bounced','email.complained','email.failed'].includes(eventType)){
  const {data:independentRecipient,error:independentRecipientError}=await db
   .from('independent_notification_delivery_jobs').select('recipient_user_id')
   .eq('provider_reference',emailId).eq('channel','email').maybeSingle();
  if(independentRecipientError)return fail(500,'webhook_update_failed','Could not resolve the independent email recipient.');
  const [{data:job,error},{error:guestError},{error:independentError}]=await Promise.all([
   db.from('notification_delivery_jobs').update({status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','queued','processing']).select('salon_id,user_id').maybeSingle(),
   db.from('guest_notification_delivery_jobs').update({status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','queued','processing']),
   db.from('independent_notification_delivery_jobs').update({status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','queued','processing'])
  ]);
  if(error||guestError||independentError)return fail(500,'webhook_update_failed','Could not record email failure.');
  if(independentRecipient&&(eventType==='email.bounced'||eventType==='email.complained')){
   const {error:independentPreferenceError}=await db.from('independent_notification_preferences').upsert({
    user_id:independentRecipient.recipient_user_id,email_enabled:false,updated_at:new Date().toISOString()
   },{onConflict:'user_id'});
   if(independentPreferenceError)return fail(500,'preference_update_failed','Independent email delivery was marked failed, but its email preference could not be suppressed.');
  }
   const {error:pendingSuppressionError}=await db.from('independent_notification_delivery_jobs').update({
    status:'suppressed',last_error:'email_recipient_suppressed',locked_at:null,updated_at:new Date().toISOString()
   }).eq('recipient_user_id',independentRecipient.recipient_user_id).eq('channel','email').in('status',['queued','retry']);
   if(pendingSuppressionError)return fail(500,'preference_update_failed','The email preference was disabled, but pending independent email jobs could not be suppressed.');
  }
  if(job&&(eventType==='email.bounced'||eventType==='email.complained')){
   const {error:preferenceError}=await db.from('notification_channel_preferences').update({
    transactional_opt_in:false,marketing_opt_in:false,opted_out_at:new Date().toISOString(),updated_at:new Date().toISOString()
   }).eq('salon_id',job.salon_id).eq('user_id',job.user_id).eq('channel','email');
   if(preferenceError)return fail(500,'preference_update_failed','Email delivery was marked failed, but the email preference could not be suppressed.');
  }
  return ok({received:true,event:eventType,matched:Boolean(job||independentRecipient)});
 }
 return ok({received:true,ignored:true,event:eventType});
}
