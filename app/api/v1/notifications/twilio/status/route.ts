import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';

export const runtime='nodejs';

export async function POST(req:Request){
  const token=process.env.TWILIO_AUTH_TOKEN;
  if(!token)return fail(503,'provider_not_configured','Twilio status callbacks are not configured.');
  const rawBody=await req.text();
  const form=new URLSearchParams(rawBody);
  const signature=req.headers.get('x-twilio-signature')??'';
  const url=process.env.TWILIO_STATUS_CALLBACK_URL;
  if(!url)return fail(503,'callback_url_not_configured','Twilio callback URL is not configured.');
  let data=url;
  for(const [key,value] of [...form.entries()].sort(([a],[b])=>a.localeCompare(b)))data+=key+value;
  const expected=createHmac('sha1',token).update(data).digest('base64');
  const a=Buffer.from(signature),b=Buffer.from(expected);
  if(a.length!==b.length||!timingSafeEqual(a,b))return fail(401,'invalid_signature','Invalid provider signature.');
  const sid=form.get('MessageSid'),status=form.get('MessageStatus');
  if(!sid||!status)return fail(400,'invalid_callback','Missing provider message status.');
  const normalized=status==='delivered'||status==='read'?'delivered':status==='failed'||status==='undelivered'?'failed':null;
  if(!normalized)return ok({ignored:true});
  const db=admin();
  const {data:salonMatch,error:salonMatchError}=await db.from('notification_delivery_jobs')
    .select('id,status').eq('provider_reference',sid).in('channel',['sms','whatsapp']).maybeSingle();
  if(salonMatchError)return fail(500,'callback_update_failed','Could not resolve the Salon delivery event.');
  if(salonMatch){
    const eventKey=`${sid}:${status}`;
    const payloadHash=createHash('sha256').update(rawBody).digest('hex');
    const {error:salonLedgerError}=await db.from('salon_notification_delivery_events').upsert({
      provider:'twilio',provider_event_key:eventKey,provider_reference:sid,event_type:`message.${status}`,
      notification_delivery_job_id:salonMatch.id,payload_sha256:payloadHash
    },{onConflict:'provider,provider_event_key',ignoreDuplicates:true});
    if(salonLedgerError)return fail(500,'callback_audit_failed','Could not record the Salon provider callback.');
    const {data:salonEvent,error:salonReadError}=await db.from('salon_notification_delivery_events')
      .select('id,processed_at,payload_sha256').eq('provider','twilio').eq('provider_event_key',eventKey).maybeSingle();
    if(salonReadError||!salonEvent)return fail(500,'callback_audit_failed','Could not verify the Salon provider callback.');
    if(salonEvent.payload_sha256!==payloadHash)return fail(409,'event_key_conflict','The provider event key was reused with a different payload.');
    if(salonEvent.processed_at)return ok({updated:false,duplicate:true,scope:'salon'});
    if(normalized==='delivered'){
      const {error}=await db.rpc('mark_notification_delivery_delivered',{
        p_job_id:salonMatch.id,p_provider_reference:sid
      });
      if(error)return fail(500,'callback_update_failed','Could not complete the Salon delivery.');
    }else{
      const {error}=await db.from('notification_delivery_jobs').update({
        status:'failed',last_error:'provider_delivery_failed',locked_at:null,updated_at:new Date().toISOString()
      }).eq('id',salonMatch.id).in('status',['sent','queued','processing']);
      if(error)return fail(500,'callback_update_failed','Could not record the Salon delivery failure.');
    }
    const {error:completeError}=await db.from('salon_notification_delivery_events')
      .update({processed_at:new Date().toISOString(),processing_error:null})
      .eq('id',salonEvent.id).is('processed_at',null);
    if(completeError)return fail(500,'callback_audit_failed','Could not finalize the Salon provider callback.');
    return ok({updated:true,scope:'salon'});
  }
  let {data:independentMatch,error:independentMatchError}=await db.from('independent_notification_delivery_jobs')
    .select('id').eq('provider_reference',sid).maybeSingle();
  if(independentMatchError)return fail(500,'callback_update_failed','Could not resolve the independent delivery event.');
  const eventKey=`${sid}:${status}`;
  const {error:ledgerError}=await db.from('independent_notification_delivery_events').upsert({
    provider:'twilio',provider_event_key:eventKey,provider_reference:sid,event_type:`message.${status}`,
    delivery_job_id:independentMatch?.id??null,payload_sha256:createHash('sha256').update(rawBody).digest('hex')
  },{onConflict:'provider,provider_event_key',ignoreDuplicates:true});
  if(ledgerError)return fail(500,'callback_audit_failed','Could not record the provider callback.');
  const {data:ledgerEvent,error:ledgerReadError}=await db.from('independent_notification_delivery_events')
    .select('id,processed_at').eq('provider','twilio').eq('provider_event_key',eventKey).maybeSingle();
  if(ledgerReadError||!ledgerEvent)return fail(500,'callback_audit_failed','Could not verify the provider callback record.');
  if(!independentMatch){
    const retryLookup=await db.from('independent_notification_delivery_jobs').select('id').eq('provider_reference',sid).maybeSingle();
    if(retryLookup.error)return fail(500,'callback_update_failed','Could not recheck the independent delivery event.');
    independentMatch=retryLookup.data;
  }
  if(ledgerEvent.processed_at)return ok({updated:false,duplicate:true});
  const patch={
    status:normalized,last_error:normalized==='failed'?'provider_delivery_failed':null,
    delivered_at:normalized==='delivered'?new Date().toISOString():null,locked_at:null,updated_at:new Date().toISOString()
  };
  const [{error},{error:guestError}]=await Promise.all([
    db.from('notification_delivery_jobs').update(patch).eq('provider_reference',sid),
    db.from('guest_notification_delivery_jobs').update(patch).eq('provider_reference',sid)
  ]);
  const {error:independentError}=await db.from('independent_notification_delivery_jobs').update(patch)
    .eq('provider_reference',sid).in('status',['sent','processing']);
  if(error||guestError||independentError)return fail(500,'callback_update_failed','Could not update delivery status.');
  if(independentMatch){
    const {error:completeError}=await db.from('independent_notification_delivery_events')
      .update({delivery_job_id:independentMatch.id,processed_at:new Date().toISOString(),processing_error:null}).eq('id',ledgerEvent.id).is('processed_at',null);
    if(completeError)return fail(500,'callback_audit_failed','Could not finalize the provider callback record.');
  }
  return ok({updated:true});
}
