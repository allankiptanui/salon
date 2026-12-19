import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { decryptGuestNotificationPayload } from '@/lib/notifications/guest-payload';

export const runtime='nodejs';
const retryMinutes=[1,5,15,60,360,720,1440,2880,4320,4320];

function retryAt(attempt:number){return new Date(Date.now()+retryMinutes[Math.min(Math.max(attempt-1,0),retryMinutes.length-1)]*60_000).toISOString();}
function normalizePhone(value:string){const digits=value.replace(/[^0-9+]/g,'');return digits.startsWith('+')?digits:`+${digits.replace(/^0/,'254')}`;}

async function sendEmail(to:string,title:string,body:string,jobId:string){
  const key=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL;
  if(!key||!from)return {configured:false as const};
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':jobId},body:JSON.stringify({from,to,subject:title,text:body??''})});
  const data=await response.json().catch(()=>({}));
  return response.ok?{configured:true as const,ok:true,reference:data.id as string|undefined}:{configured:true as const,ok:false};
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
  const response=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{
    method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},body:form
  });
  const data=await response.json().catch(()=>({}));
  return response.ok?{configured:true as const,ok:true,reference:data.sid as string|undefined}:{configured:true as const,ok:false};
}

export async function POST(req:Request){
  const secret=process.env.NOTIFICATION_DISPATCH_SECRET;
  if(!secret||req.headers.get('authorization')!==`Bearer ${secret}`)return fail(401,'unauthorized','Invalid dispatch credential.');
  const db=admin();
  const {data:jobs,error}=await db.rpc('claim_notification_delivery_jobs',{p_limit:25});
  if(error){console.error('[notification-dispatch] claim failed:',error.message);return fail(500,'queue_unavailable','Could not claim notification jobs.');}
  const results={sent:0,queuedForRetry:0,failed:0,suppressed:0};
  for(const job of (jobs??[]) as any[]){
    const contact=job.channel==='email'?job.email:job.phone;
    if(!contact){
      await db.from('notification_delivery_jobs').update({status:'suppressed',last_error:'recipient_contact_missing',locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id);
      results.suppressed++;continue;
    }
    let outcome:any;
    if(job.channel==='email')outcome=await sendEmail(contact,job.title,job.body??'',job.job_id);
    else outcome=await sendTwilio(job.channel,contact,job.title,job.body??'');
    if(!outcome.configured){
      await db.from('notification_delivery_jobs').update({status:'failed',attempts:5,last_error:'provider_not_configured',locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id);
      results.failed++;continue;
    }
    if(outcome.ok){
      await db.from('notification_delivery_jobs').update({status:'sent',provider_reference:outcome.reference??null,last_error:null,locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id);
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
  const {data:independentJobs,error:independentClaimError}=await db.rpc('claim_independent_notification_delivery_jobs',{p_limit:25});
  if(independentClaimError){
    console.error('[notification-dispatch] independent claim failed:',independentClaimError.message);
  }else{
    for(const job of (independentJobs??[]) as any[]){
      const contact=job.channel==='email'?job.email:job.phone;
      if(!contact){
        await db.from('independent_notification_delivery_jobs').update({status:'suppressed',last_error:'recipient_contact_missing',locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id);
        results.suppressed++;continue;
      }
      let outcome:any;
      try {
        if(job.channel==='email')outcome=await sendEmail(contact,job.title,job.body??'',job.job_id);
        else outcome=await sendTwilio(job.channel,contact,job.title,job.body??'');
      } catch(error) {
        console.error('[notification-dispatch] independent provider submission outcome unknown:',error);
        const {error:updateError}=await db.from('independent_notification_delivery_jobs').update({
          status:'failed',last_error:'provider_submission_outcome_unknown',locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id).eq('status','processing');
        if(updateError)console.error('[notification-dispatch] could not park ambiguous independent job:',updateError.message);
        results.failed++;continue;
      }
      if(!outcome.configured){
        await db.from('independent_notification_delivery_jobs').update({
          status:'retry',attempts:Math.max(0,Number(job.attempts)-1),last_error:'provider_not_configured',
          next_attempt_at:new Date(Date.now()+60*60_000).toISOString(),locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id);
        results.queuedForRetry++;continue;
      }
      if(outcome.ok && !outcome.reference){
        const {error:updateError}=await db.from('independent_notification_delivery_jobs').update({
          status:'failed',last_error:'provider_submission_reference_missing',locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id).eq('status','processing');
        if(updateError)console.error('[notification-dispatch] could not park independent job without provider reference:',updateError.message);
        results.failed++;continue;
      }
      if(outcome.ok){
        const {data:markedSent,error:markSentError}=await db.from('independent_notification_delivery_jobs').update({
          status:'sent',provider_reference:outcome.reference,last_error:null,locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id).eq('status','processing').select('id').maybeSingle();
        if(markSentError){
          console.error('[notification-dispatch] provider accepted independent message but sent-state update failed:',markSentError.message);
          results.failed++;continue;
        }
        if(!markedSent){
          console.warn('[notification-dispatch] independent job state changed before sent-state update:',job.job_id);
          continue;
        }
        results.sent++;continue;
      }
      const exhausted=Number(job.attempts)>=10;
      await db.from('independent_notification_delivery_jobs').update({
        status:exhausted?'failed':'retry',last_error:'provider_delivery_failed',
        next_attempt_at:exhausted?new Date().toISOString():retryAt(Number(job.attempts)),
        locked_at:null,updated_at:new Date().toISOString()
      }).eq('id',job.job_id);
      if(exhausted)results.failed++;else results.queuedForRetry++;
    }
  }
  const {data:guestJobs,error:guestClaimError}=await db.rpc('claim_guest_notification_jobs',{p_limit:25});
  if(guestClaimError){
    console.error('[notification-dispatch] guest claim failed:',guestClaimError.message);
  } else {
    for(const job of (guestJobs??[]) as any[]){
      try{
        const payload=decryptGuestNotificationPayload({
          ciphertext:job.payload_ciphertext,iv:job.payload_iv,tag:job.payload_tag
        });
        const outcome=job.channel==='email'
          ? await sendEmail(payload.to,payload.title,payload.body,job.job_id)
          : await sendTwilio(job.channel,payload.to,payload.title,payload.body);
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
          }).eq('id',job.job_id);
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
  return ok({claimed:(jobs??[]).length+(independentJobs??[]).length+(guestJobs??[]).length,independentClaimed:(independentJobs??[]).length,guestClaimed:(guestJobs??[]).length,...results});
}
