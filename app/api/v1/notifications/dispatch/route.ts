import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { decryptGuestNotificationPayload } from '@/lib/notifications/guest-payload';

export const runtime='nodejs';
const retryMinutes=[1,5,15,60,360];

function retryAt(attempt:number){return new Date(Date.now()+retryMinutes[Math.min(Math.max(attempt-1,0),retryMinutes.length-1)]*60_000).toISOString();}
function normalizePhone(value:string){const digits=value.replace(/[^0-9+]/g,'');return digits.startsWith('+')?digits:`+${digits.replace(/^0/,'254')}`;}

async function sendEmail(to:string,title:string,body:string,jobId:string){
  const key=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL;
  if(!key||!from)return {configured:false as const};
  try {
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':jobId},body:JSON.stringify({from,to,subject:title,text:body??''}),signal:AbortSignal.timeout(15000)});
    const data=await response.json().catch(()=>({}));
    return response.ok?{configured:true as const,ok:true,reference:data.id as string|undefined}:{configured:true as const,ok:false};
  } catch {
    return {configured:true as const,ok:false};
  }
}

async function sendTwilio(channel:'sms'|'whatsapp',toValue:string,title:string,body:string){
  const sid=process.env.TWILIO_ACCOUNT_SID,token=process.env.TWILIO_AUTH_TOKEN;
  const from=channel==='sms'?process.env.TWILIO_SMS_FROM:process.env.TWILIO_WHATSAPP_FROM;
  const whatsappTemplate=process.env.TWILIO_WHATSAPP_TEMPLATE_SID;
  if(!sid||!token||!from||(channel==='whatsapp'&&!whatsappTemplate))return {configured:false as const};
  const to=channel==='whatsapp'?`whatsapp:${normalizePhone(toValue)}`:normalizePhone(toValue);
  const form=new URLSearchParams({From:from,To:to});
  if(channel==='whatsapp'){
    form.set('ContentSid',whatsappTemplate!);
    form.set('ContentVariables',JSON.stringify({'1':title,'2':body??''}));
  }else{
    form.set('Body',`${title}\n\n${body??''}`.slice(0,1500));
  }
  if(process.env.TWILIO_STATUS_CALLBACK_URL)form.set('StatusCallback',process.env.TWILIO_STATUS_CALLBACK_URL);
  try {
    const response=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{
      method:'POST',
      headers:{Authorization:`Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},
      body:form,
      signal:AbortSignal.timeout(15_000)
    });
    const data=await response.json().catch(()=>({}));
    return response.ok
      ? {configured:true as const,ok:true,reference:data.sid as string|undefined}
      : {configured:true as const,ok:false};
  } catch {
    // Network failures and timeouts must return through the same retry path as
    // provider errors; otherwise the claimed job stays locked until lease expiry.
    return {configured:true as const,ok:false};
  }
}

export async function POST(req:Request){
  const secret=process.env.NOTIFICATION_DISPATCH_SECRET;
  if(!secret||req.headers.get('authorization')!==`Bearer ${secret}`)return fail(401,'unauthorized','Invalid dispatch credential.');
  const db=admin();
  const {data:jobs,error}=await db.rpc('claim_email_notification_delivery_jobs',{p_limit:25});
  if(error){console.error('[notification-dispatch] claim failed:',error.message);return fail(500,'queue_unavailable','Could not claim notification jobs.');}
  const results={sent:0,queuedForRetry:0,failed:0,suppressed:0};
  for(const job of (jobs??[]) as any[]){
    const contact=job.channel==='email'?job.email:job.phone;
    if(!contact){
      await db.from('notification_delivery_jobs').update({status:'suppressed',last_error:'recipient_contact_missing',locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id);
      results.suppressed++;continue;
    }
    if (job.channel === 'email') {
      // Global hard-bounce/complaint suppression applies to transactional and marketing
      // email. Fail closed if the suppression table cannot be checked.
      const { data: suppression, error: suppressionError } = await db.from('email_suppressions')
        .select('email').eq('email', String(contact).trim().toLowerCase()).maybeSingle();
      if (suppressionError) {
        await db.from('notification_delivery_jobs').update({
          status: 'queued', attempts: Math.max(0, Number(job.attempts) - 1),
          last_error: 'suppression_check_unavailable',
          next_attempt_at: new Date(Date.now() + 5 * 60_000).toISOString(),
          locked_at: null, updated_at: new Date().toISOString()
        }).eq('id', job.job_id);
        results.queuedForRetry++;
        continue;
      }
      if (suppression) {
        await db.from('notification_delivery_jobs').update({
          status: 'suppressed', last_error: 'email_address_suppressed',
          locked_at: null, updated_at: new Date().toISOString()
        }).eq('id', job.job_id);
        results.suppressed++;
        continue;
      }
    }
    let outcome:any;
    if(job.channel==='email')outcome=await sendEmail(contact,job.title,job.body??'',job.job_id);
    else outcome=await sendTwilio(job.channel,contact,job.title,job.body??'');
    if(!outcome.configured){
      // Missing credentials are an environment issue, not a recipient failure.
      // Keep the job retryable without consuming its finite provider-attempt budget.
      await db.from('notification_delivery_jobs').update({
        status:'queued',attempts:Math.max(0,Number(job.attempts)-1),
        last_error:'provider_not_configured',
        next_attempt_at:new Date(Date.now()+60*60_000).toISOString(),
        locked_at:null,updated_at:new Date().toISOString()
      }).eq('id',job.job_id);
      results.queuedForRetry++;continue;
    }
    if(outcome.ok){
      await db.from('notification_delivery_jobs').update({status:'sent',provider_reference:outcome.reference??null,last_error:null,locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id).eq('status','processing');
      results.sent++;continue;
    }
    const exhausted=Number(job.attempts)>=5;
    await db.from('notification_delivery_jobs').update({
      status:exhausted?'failed':'queued',last_error:'provider_delivery_failed',
      next_attempt_at:exhausted?new Date().toISOString():retryAt(Number(job.attempts)),
      locked_at:null,updated_at:new Date().toISOString()
    }).eq('id',job.job_id);
    if(exhausted)results.failed++;else results.queuedForRetry++;
  }
  const {data:guestJobs,error:guestClaimError}=await db.rpc('claim_guest_email_notification_jobs',{p_limit:25});
  if(guestClaimError){
    console.error('[notification-dispatch] guest claim failed:',guestClaimError.message);
  } else {
    for(const job of (guestJobs??[]) as any[]){
      try{
        const payload=decryptGuestNotificationPayload({
          ciphertext:job.payload_ciphertext,iv:job.payload_iv,tag:job.payload_tag
        });
        const { data: suppression, error: suppressionError } = await db.from('email_suppressions')
          .select('email').eq('email', String(payload.to).trim().toLowerCase()).maybeSingle();
        if (suppressionError) {
          await db.from('guest_notification_delivery_jobs').update({
            status:'queued',attempts:Math.max(0,Number(job.attempts)-1),
            last_error:'suppression_check_unavailable',
            next_attempt_at:new Date(Date.now()+5*60_000).toISOString(),
            locked_at:null,updated_at:new Date().toISOString()
          }).eq('id',job.job_id);
          results.queuedForRetry++;continue;
        }
        if (suppression) {
          await db.from('guest_notification_delivery_jobs').update({
            status:'suppressed',last_error:'email_address_suppressed',
            locked_at:null,updated_at:new Date().toISOString()
          }).eq('id',job.job_id);
          results.suppressed++;continue;
        }
        const outcome=await sendEmail(payload.to,payload.title,payload.body,job.job_id);
        if(!outcome.configured){
          await db.from('guest_notification_delivery_jobs').update({
            status:'queued',attempts:Math.max(0,Number(job.attempts)-1),last_error:'provider_not_configured',
            next_attempt_at:new Date(Date.now()+60*60_000).toISOString(),
            locked_at:null,updated_at:new Date().toISOString()
          }).eq('id',job.job_id);
          results.queuedForRetry++;continue;
        }
        if(outcome.ok){
          await db.from('guest_notification_delivery_jobs').update({
            status:'sent',provider_reference:outcome.reference??null,last_error:null,
            sent_at:new Date().toISOString(),locked_at:null,updated_at:new Date().toISOString()
          }).eq('id',job.job_id).eq('status','processing');
          results.sent++;continue;
        }
        const exhausted=Number(job.attempts)>=Number(job.max_attempts);
        await db.from('guest_notification_delivery_jobs').update({
          status:exhausted?'failed':'queued',last_error:'provider_delivery_failed',
          next_attempt_at:exhausted?new Date().toISOString():retryAt(Number(job.attempts)),
          locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id);
        if(exhausted)results.failed++;else results.queuedForRetry++;
      }catch(error){
        console.error('[notification-dispatch] guest payload failed:',error);
        await db.from('guest_notification_delivery_jobs').update({
          status:'failed',last_error:'payload_decryption_failed',locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id);
        results.failed++;
      }
    }
  }
  return ok({claimed:(jobs??[]).length+(guestJobs??[]).length,guestClaimed:(guestJobs??[]).length,...results});
}
