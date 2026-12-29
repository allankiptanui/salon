import {createHash} from 'node:crypto';
import {admin} from '@/lib/supabase/admin';
import {fail,ok} from '@/lib/api';
import {verifyResendWebhookSignature} from '@/lib/notifications/resend-webhook';
import {readRequestBodyLimited} from '@/lib/notifications/read-limited-body';

export const runtime='nodejs';
const MAX_WEBHOOK_BYTES=256*1024;

async function recordProviderEvent(db:any,args:{eventKey:string;reference:string;eventType:string;payload:string;jobId:string|null}){
 const {error}=await db.from('independent_notification_delivery_events').upsert({
  provider:'resend',provider_event_key:args.eventKey,provider_reference:args.reference,event_type:args.eventType,
  delivery_job_id:args.jobId,payload_sha256:createHash('sha256').update(args.payload).digest('hex')
 },{onConflict:'provider,provider_event_key',ignoreDuplicates:true});
 if(error)throw error;
 const {data,error:readError}=await db.from('independent_notification_delivery_events')
  .select('id,processed_at').eq('provider','resend').eq('provider_event_key',args.eventKey).maybeSingle();
 if(readError||!data)throw readError??new Error('provider_event_not_recorded');
 return data as {id:string;processed_at:string|null};
}
async function recordSalonProviderEvent(db:any,args:{eventKey:string;reference:string;eventType:string;payload:string;jobId:string}){
 const hash=createHash('sha256').update(args.payload).digest('hex');
 const {error}=await db.from('salon_notification_delivery_events').upsert({
  provider:'resend',provider_event_key:args.eventKey,provider_reference:args.reference,event_type:args.eventType,
  notification_delivery_job_id:args.jobId,payload_sha256:hash
 },{onConflict:'provider,provider_event_key',ignoreDuplicates:true});
 if(error)throw error;
 const {data,error:readError}=await db.from('salon_notification_delivery_events')
  .select('id,processed_at,payload_sha256').eq('provider','resend').eq('provider_event_key',args.eventKey).maybeSingle();
 if(readError||!data)throw readError??new Error('salon_provider_event_not_recorded');
 if(data.payload_sha256!==hash)throw new Error('provider_event_key_conflict');
 return data as {id:string;processed_at:string|null;payload_sha256:string};
}
async function completeSalonProviderEvent(db:any,id:string){
 const {error}=await db.from('salon_notification_delivery_events')
  .update({processed_at:new Date().toISOString(),processing_error:null}).eq('id',id).is('processed_at',null);
 if(error)throw error;
}
async function completeProviderEvent(db:any,id:string,jobId:string|null){
 const patch:any={processed_at:new Date().toISOString(),processing_error:null};
 if(jobId)patch.delivery_job_id=jobId;
 const {error}=await db.from('independent_notification_delivery_events')
  .update(patch).eq('id',id).is('processed_at',null);
 if(error)throw error;
}

export async function POST(req:Request){
 const secret=process.env.RESEND_WEBHOOK_SECRET;
 if(!secret)return fail(503,'webhook_not_configured','Resend webhook verification is not configured.');
 const body=await readRequestBodyLimited(req,MAX_WEBHOOK_BYTES);
 if(!body.ok){
  if(body.reason==='too_large')return fail(413,'payload_too_large','Webhook payload exceeds the allowed size.');
  return fail(400,'invalid_payload','Webhook body must be valid UTF-8.');
 }
 const payload=body.body;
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
 const supported=['email.delivery_delayed','email.delivered','email.bounced','email.complained','email.failed'].includes(eventType);
 if(!supported)return ok({received:true,ignored:true,event:eventType});
 const {data:salonMatch,error:salonMatchError}=await db.from('notification_delivery_jobs')
  .select('id,salon_id,user_id,status').eq('provider_reference',emailId).eq('channel','email').maybeSingle();
 if(salonMatchError)return fail(500,'webhook_update_failed','Could not resolve the Salon delivery event.');
 if(salonMatch){
  let providerEvent:{id:string;processed_at:string|null;payload_sha256:string};
  try{
   providerEvent=await recordSalonProviderEvent(db,{eventKey:headers.id!,reference:emailId,eventType,payload,jobId:salonMatch.id});
  }catch(error){
   if(error instanceof Error&&error.message==='provider_event_key_conflict')return fail(409,'event_key_conflict','The provider event key was reused with a different payload.');
   console.error('[resend-status] Salon provider event ledger write failed:',error);
   return fail(500,'webhook_audit_failed','Could not record the Salon provider event.');
  }
  if(providerEvent.processed_at)return ok({received:true,duplicate:true,event:eventType,scope:'salon'});
  if(salonMatch.status==='delivered'&&eventType!=='email.delivered'){
   await completeSalonProviderEvent(db,providerEvent.id);
   return ok({received:true,ignored:true,event:eventType,scope:'salon'});
  }
  if(eventType==='email.delivery_delayed'){
   const {error}=await db.from('notification_delivery_jobs').update({
    last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()
   }).eq('id',salonMatch.id).eq('status','sent');
   if(error)return fail(500,'webhook_update_failed','Could not record the Salon provider delay.');
  }else if(eventType==='email.delivered'){
   const {error}=await db.rpc('mark_notification_delivery_delivered',{
    p_job_id:salonMatch.id,p_provider_reference:emailId
   });
   if(error)return fail(500,'webhook_update_failed','Could not complete the Salon email delivery.');
  }else{
   const {error}=await db.from('notification_delivery_jobs').update({
    status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()
   }).eq('id',salonMatch.id).in('status',['sent','queued','processing']);
   if(error)return fail(500,'webhook_update_failed','Could not record the Salon email failure.');
   if(eventType==='email.bounced'||eventType==='email.complained'){
    const {error:preferenceError}=await db.from('notification_channel_preferences').update({
     transactional_opt_in:false,marketing_opt_in:false,opted_out_at:new Date().toISOString(),updated_at:new Date().toISOString()
    }).eq('salon_id',salonMatch.salon_id).eq('user_id',salonMatch.user_id).eq('channel','email');
    if(preferenceError)return fail(500,'preference_update_failed','The Salon email job failed, but its email preference could not be suppressed.');
   }
  }
  try{await completeSalonProviderEvent(db,providerEvent.id);}catch{return fail(500,'webhook_audit_failed','Could not finalize the Salon provider event.');}
  return ok({received:true,event:eventType,scope:'salon'});
 }
 let {data:independentMatch,error:independentMatchError}=await db.from('independent_notification_delivery_jobs')
  .select('id,recipient_user_id').eq('provider_reference',emailId).eq('channel','email').maybeSingle();
 if(independentMatchError)return fail(500,'webhook_update_failed','Could not resolve the independent delivery event.');
 let providerEvent:{id:string;processed_at:string|null};
 try{
  providerEvent=await recordProviderEvent(db,{eventKey:headers.id!,reference:emailId,eventType,payload,jobId:independentMatch?.id??null});
 }catch(error){
  console.error('[resend-status] event ledger write failed:',error);
  return fail(500,'webhook_audit_failed','Could not record the provider event.');
 }
 if(!independentMatch){
  const retryLookup=await db.from('independent_notification_delivery_jobs').select('id,recipient_user_id')
   .eq('provider_reference',emailId).eq('channel','email').maybeSingle();
  if(retryLookup.error)return fail(500,'webhook_update_failed','Could not recheck the independent delivery event.');
  independentMatch=retryLookup.data;
 }
 if(providerEvent.processed_at)return ok({received:true,duplicate:true,event:eventType});
 if(eventType==='email.delivery_delayed'){
  const [{error},{error:guestError},{error:independentError}]=await Promise.all([
   db.from('notification_delivery_jobs').update({last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('guest_notification_delivery_jobs').update({last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('independent_notification_delivery_jobs').update({last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').eq('status','sent')
  ]);
  if(error||guestError||independentError)return fail(500,'webhook_update_failed','Could not record the provider delay.');
  if(independentMatch)try{await completeProviderEvent(db,providerEvent.id,independentMatch?.id??null);}catch{return fail(500,'webhook_audit_failed','Could not finalize the provider event.');}
  return ok({received:true,event:eventType});
 }
 if(eventType==='email.delivered'){
  const patch={status:'delivered',delivered_at:new Date().toISOString(),last_error:null,locked_at:null,updated_at:new Date().toISOString()};
  const [{error},{error:guestError},{error:independentError}]=await Promise.all([
   db.from('notification_delivery_jobs').update(patch).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('guest_notification_delivery_jobs').update(patch).eq('provider_reference',emailId).eq('channel','email').eq('status','sent'),
   db.from('independent_notification_delivery_jobs').update(patch).eq('provider_reference',emailId).eq('channel','email').eq('status','sent')
  ]);
  if(error||guestError||independentError)return fail(500,'webhook_update_failed','Could not record email delivery.');
  if(independentMatch)try{await completeProviderEvent(db,providerEvent.id,independentMatch?.id??null);}catch{return fail(500,'webhook_audit_failed','Could not finalize the provider event.');}
  return ok({received:true,event:eventType});
 }
 if(['email.bounced','email.complained','email.failed'].includes(eventType)){
  const independentRecipient=independentMatch;
  const [{data:job,error},{error:guestError},{error:independentError}]=await Promise.all([
   db.from('notification_delivery_jobs').update({status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','queued','processing','retry']).select('salon_id,user_id').maybeSingle(),
   db.from('guest_notification_delivery_jobs').update({status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','queued','processing']),
   db.from('independent_notification_delivery_jobs').update({status:'failed',last_error:eventType,locked_at:null,updated_at:new Date().toISOString()}).eq('provider_reference',emailId).eq('channel','email').in('status',['sent','queued','processing','retry'])
  ]);
  if(error||guestError||independentError)return fail(500,'webhook_update_failed','Could not record email failure.');
  if(independentRecipient&&(eventType==='email.bounced'||eventType==='email.complained')){
   const {error:independentPreferenceError}=await db.from('independent_notification_preferences').upsert({
    user_id:independentRecipient.recipient_user_id,email_enabled:false,updated_at:new Date().toISOString()
   },{onConflict:'user_id'});
   if(independentPreferenceError)return fail(500,'preference_update_failed','Independent email delivery was marked failed, but its email preference could not be suppressed.');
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
  if(independentMatch)try{await completeProviderEvent(db,providerEvent.id,independentMatch?.id??null);}catch{return fail(500,'webhook_audit_failed','Could not finalize the provider event.');}
  return ok({received:true,event:eventType,matched:Boolean(job||independentRecipient)});
 }
 return ok({received:true,ignored:true,event:eventType});
}
