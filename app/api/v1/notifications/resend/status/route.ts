import {createHash} from 'node:crypto';
import {admin} from '@/lib/supabase/admin';
import {fail,ok} from '@/lib/api';
import {verifyResendWebhookSignature} from '@/lib/notifications/resend-webhook';
import {readRequestBodyLimited} from '@/lib/notifications/read-limited-body';

export const runtime='nodejs';
const MAX_WEBHOOK_BYTES=256*1024;
const SUPPORTED_EVENTS=new Set([
  'email.delivery_delayed',
  'email.delivered',
  'email.bounced',
  'email.complained',
  'email.failed'
]);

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
  if(!verifyResendWebhookSignature(payload,headers,secret))
    return fail(401,'invalid_signature','Invalid or expired provider signature.');

  let event:any;
  try{event=JSON.parse(payload);}catch{return fail(400,'invalid_payload','Invalid webhook payload.');}
  const emailId=event?.data?.email_id;
  const eventType=event?.type;
  if(typeof emailId!=='string'||!emailId.trim()||typeof eventType!=='string')
    return fail(400,'invalid_payload','Missing email event reference.');
  if(!SUPPORTED_EVENTS.has(eventType))
    return ok({received:true,ignored:true,event:eventType});
  if(!headers.id)
    return fail(400,'invalid_payload','Missing provider event identifier.');

  const recipients=event?.data?.to;
  const recipient=Array.isArray(recipients)?recipients.find((value:any)=>typeof value==='string'):recipients;
  const email=typeof recipient==='string'?recipient.trim().toLowerCase():null;
  if(['email.bounced','email.complained'].includes(eventType)&&(!email||!email.includes('@')))
    return fail(400,'invalid_payload','Bounce and complaint events must include a recipient email.');

  const db=admin();
  const {data,error}=await db.rpc('record_resend_webhook_event_v1',{
    p_event_id:headers.id,
    p_event_type:eventType,
    p_email:email,
    p_provider_reference:emailId.trim(),
    p_payload_sha256:createHash('sha256').update(payload).digest('hex')
  });
  if(error){
    if(error.message?.includes('provider_event_key_conflict'))
      return fail(409,'event_key_conflict','The provider event key was reused with a different payload.');
    if(error.message?.includes('provider_reference_not_unique'))
      return fail(409,'provider_reference_conflict','The provider reference matches more than one delivery queue.');
    console.error('[resend-status] transactional callback processing failed:',error.message);
    return fail(500,'webhook_processing_failed','Could not process the provider callback.');
  }

  const status=typeof data==='string'?data:'processed';
  return ok({
    received:true,
    duplicate:status==='duplicate',
    pending:status==='pending',
    event:eventType
  });
}
