import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { decryptGuestNotificationPayload } from '@/lib/notifications/guest-payload';
import { checkEmailSuppression } from '@/lib/notifications/email-suppression';

export const runtime='nodejs';
const retryMinutes=[1,5,15,60,360,720,1440,2880,4320,4320];

function retryAt(attempt:number){return new Date(Date.now()+retryMinutes[Math.min(Math.max(attempt-1,0),retryMinutes.length-1)]*60_000).toISOString();}
function normalizePhone(value:string){const digits=value.replace(/[^0-9+]/g,'');return digits.startsWith('+')?digits:`+${digits.replace(/^0/,'254')}`;}

async function replayPendingResendEvents(db:any,providerReference:string){
  const {error}=await db.rpc('replay_resend_webhook_events_v1',{p_provider_reference:providerReference});
  if(error)console.error('[notification-dispatch] pending Resend callback replay failed:',error.message);
}

async function persistIndependentSubmission(db:any,jobId:string,providerReference:string){
  const patch={status:'sent',provider_reference:providerReference,last_error:null,locked_at:null,updated_at:new Date().toISOString()};
  let result=await db.from('independent_notification_delivery_jobs').update(patch)
    .eq('id',jobId).eq('status','processing').select('id').maybeSingle();
  if(result.error){
    console.error('[notification-dispatch] first provider acceptance persistence attempt failed:',result.error.message);
    result=await db.from('independent_notification_delivery_jobs').update(patch)
      .eq('id',jobId).eq('status','processing').select('id').maybeSingle();
  }
  if(result.error)return {ok:false,error:result.error};
  if(result.data)return {ok:true,error:null};
  const {data:current,error:readError}=await db.from('independent_notification_delivery_jobs')
    .select('status,provider_reference').eq('id',jobId).maybeSingle();
  if(readError)return {ok:false,error:readError};
  return {ok:Boolean(current&&current.provider_reference===providerReference&&current.status!=='processing'),error:null};
}

async function replayPendingIndependentProviderEvents(db:any,jobId:string,providerReference:string){
  const {data:job,error:jobError}=await db.from('independent_notification_delivery_jobs')
    .select('recipient_user_id,channel').eq('id',jobId).maybeSingle();
  if(jobError||!job)return;
  const expectedProvider=job.channel==='email'?'resend':'twilio';
  const {data:events,error:eventError}=await db.from('independent_notification_delivery_events')
    .select('id,provider,event_type').eq('provider',expectedProvider).eq('provider_reference',providerReference).is('processed_at',null)
    .order('received_at',{ascending:true});
  if(eventError||!events?.length)return;
  for(const event of events){
    const {error:linkError}=await db.from('independent_notification_delivery_events')
      .update({delivery_job_id:jobId}).eq('id',event.id).is('processed_at',null);
    if(linkError){console.error('[notification-dispatch] could not link pending provider event to its job:',linkError.message);continue;}
    const failed=['email.bounced','email.complained','email.failed','message.failed','message.undelivered'].includes(event.event_type);
    const delivered=['email.delivered','message.delivered','message.read'].includes(event.event_type);
    const delayed=event.event_type==='email.delivery_delayed';
    if(failed||delivered){
      const {error:updateError}=await db.from('independent_notification_delivery_jobs').update({
        status:failed?'failed':'delivered',
        last_error:failed?event.event_type:null,
        delivered_at:delivered?new Date().toISOString():null,
        locked_at:null,updated_at:new Date().toISOString()
      }).eq('id',jobId).in('status',['sent','processing']);
      if(updateError){console.error('[notification-dispatch] pending provider callback replay failed:',updateError.message);continue;}
      if(failed&&(event.event_type==='email.bounced'||event.event_type==='email.complained')){
        const {error:preferenceError}=await db.from('independent_notification_preferences').upsert({
          user_id:job.recipient_user_id,email_enabled:false,updated_at:new Date().toISOString()
        },{onConflict:'user_id'});
        if(preferenceError){console.error('[notification-dispatch] replayed bounce preference suppression failed:',preferenceError.message);continue;}
        const {error:suppressionError}=await db.from('independent_notification_delivery_jobs').update({
          status:'suppressed',last_error:'email_recipient_suppressed',locked_at:null,updated_at:new Date().toISOString()
        }).eq('recipient_user_id',job.recipient_user_id).eq('channel','email').in('status',['queued','retry']);
        if(suppressionError){console.error('[notification-dispatch] replayed bounce queue suppression failed:',suppressionError.message);continue;}
      }
    }else if(delayed){
      const {error:delayError}=await db.from('independent_notification_delivery_jobs').update({
        last_error:'provider_delivery_delayed',updated_at:new Date().toISOString()
      }).eq('id',jobId).eq('status','sent');
      if(delayError){console.error('[notification-dispatch] delayed callback replay failed:',delayError.message);continue;}
    }
    const {error:completeError}=await db.from('independent_notification_delivery_events')
      .update({delivery_job_id:jobId,processed_at:new Date().toISOString(),processing_error:null})
      .eq('id',event.id).is('processed_at',null);
    if(completeError)console.error('[notification-dispatch] provider callback audit completion failed:',completeError.message);
  }
}

async function sendEmail(to:string,title:string,body:string,jobId:string){
  const key=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL;
  if(!key||!from)return {configured:false as const};
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':jobId},body:JSON.stringify({from,to,subject:title,text:body??''})});
  const data=await response.json().catch(()=>({}));
  return response.ok?{configured:true as const,ok:true,reference:data.id as string|undefined}:{configured:true as const,ok:false,ambiguous:response.status>=500};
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
  return response.ok?{configured:true as const,ok:true,reference:data.sid as string|undefined}:{configured:true as const,ok:false,ambiguous:response.status>=500};
}

export async function POST(req:Request){
  const secret=process.env.NOTIFICATION_DISPATCH_SECRET;
  if(!secret||req.headers.get('authorization')!==`Bearer ${secret}`)return fail(401,'unauthorized','Invalid dispatch credential.');
  const db=admin();
  const {data:pendingCallbacks,error:pendingCallbackError}=await db.from('independent_notification_delivery_events')
    .select('delivery_job_id,provider_reference').not('delivery_job_id','is',null).is('processed_at',null)
    .order('received_at',{ascending:true}).limit(100);
  if(pendingCallbackError)console.error('[notification-dispatch] pending callback lookup failed:',pendingCallbackError.message);
  else for(const callback of pendingCallbacks??[]){
    await replayPendingIndependentProviderEvents(db,callback.delivery_job_id,callback.provider_reference);
  }
  const {data:jobs,error}=await db.rpc('claim_notification_delivery_jobs',{p_limit:25});
  if(error){console.error('[notification-dispatch] claim failed:',error.message);return fail(500,'queue_unavailable','Could not claim notification jobs.');}
  const results={sent:0,queuedForRetry:0,failed:0,suppressed:0};
  for(const job of (jobs??[]) as any[]){
    const contact=job.channel==='email'?job.email:job.phone;
    if(!contact){
      await db.from('notification_delivery_jobs').update({status:'suppressed',last_error:'recipient_contact_missing',locked_at:null,updated_at:new Date().toISOString()}).eq('id',job.job_id).eq('status','processing');
      results.suppressed++;continue;
    }
    if(job.channel==='email'){
      const suppression=await checkEmailSuppression(db,String(contact));
      if(suppression!=='clear'){
        const isSuppressed=suppression==='suppressed';
        const patch=isSuppressed
          ? {status:'suppressed',last_error:'email_address_suppressed',locked_at:null,updated_at:new Date().toISOString()}
          : {status:'queued',attempts:Math.max(0,Number(job.attempts)-1),last_error:'suppression_check_unavailable',next_attempt_at:new Date(Date.now()+5*60_000).toISOString(),locked_at:null,updated_at:new Date().toISOString()};
        const {error:suppressionUpdateError}=await db.from('notification_delivery_jobs').update(patch).eq('id',job.job_id).eq('status','processing');
        if(suppressionUpdateError){console.error('[notification-dispatch] could not persist Salon email suppression decision:',suppressionUpdateError.message);results.failed++;}
        else if(isSuppressed)results.suppressed++;
        else results.queuedForRetry++;
        continue;
      }
    }
    let outcome:any;
    try {
      if(job.channel==='email')outcome=await sendEmail(contact,job.title,job.body??'',job.job_id);
      else outcome=await sendTwilio(job.channel,contact,job.title,job.body??'');
    } catch(error) {
      console.error('[notification-dispatch] Salon provider submission outcome unknown:',error);
      const exhausted=Number(job.attempts)>=Number(job.max_attempts??5);
      const {error:updateError}=await db.from('notification_delivery_jobs').update({
        status:exhausted?'failed':'queued',
        last_error:'provider_submission_outcome_unknown',
        next_attempt_at:exhausted?new Date().toISOString():retryAt(Number(job.attempts)),
        locked_at:null,updated_at:new Date().toISOString()
      }).eq('id',job.job_id).eq('status','processing');
      if(updateError)console.error('[notification-dispatch] could not persist Salon retry state:',updateError.message);
      if(exhausted)results.failed++;else results.queuedForRetry++;
      continue;
    }
    if(!outcome.configured){
      await db.from('notification_delivery_jobs').update({
        status:'failed',attempts:Number(job.max_attempts??5),last_error:'provider_not_configured',
        locked_at:null,updated_at:new Date().toISOString()
      }).eq('id',job.job_id).eq('status','processing');
      results.failed++;continue;
    }
    if(outcome.ok){
      if(!outcome.reference){
        await db.from('notification_delivery_jobs').update({
          status:'failed',last_error:'provider_submission_reference_missing',
          locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id).eq('status','processing');
        results.failed++;continue;
      }
      const {data:completed,error:completionError}=await db.rpc('complete_notification_delivery_job',{
        p_job_id:job.job_id,p_provider_reference:outcome.reference
      });
      if(completionError||!completed){
        console.error('[notification-dispatch] provider accepted Salon message but completion persistence failed:',completionError?.message??job.job_id);
        results.failed++;continue;
      }
      if(job.channel==='email')await replayPendingResendEvents(db,outcome.reference);
      results.sent++;continue;
    }
    const exhausted=Number(job.attempts)>=Number(job.max_attempts??5);
    const {error:updateError}=await db.from('notification_delivery_jobs').update({
      status:exhausted?'failed':'queued',
      last_error:'provider_delivery_failed',
      next_attempt_at:exhausted?new Date().toISOString():retryAt(Number(job.attempts)),
      locked_at:null,updated_at:new Date().toISOString()
    }).eq('id',job.job_id).eq('status','processing');
    if(updateError)console.error('[notification-dispatch] Salon retry-state persistence failed:',updateError.message);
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
        const persisted=await persistIndependentSubmission(db,job.job_id,outcome.reference);
        if(!persisted.ok){
          console.error('[notification-dispatch] provider accepted independent message but sent-state persistence remains unresolved:',persisted.error?.message??job.job_id);
          results.failed++;continue;
        }
        if(job.channel==='email')await replayPendingResendEvents(db,outcome.reference);
        await replayPendingIndependentProviderEvents(db,job.job_id,outcome.reference);
        results.sent++;continue;
      }
      if(outcome.ambiguous){
        const {error:updateError}=await db.from('independent_notification_delivery_jobs').update({
          status:'failed',last_error:'provider_submission_outcome_unknown',locked_at:null,updated_at:new Date().toISOString()
        }).eq('id',job.job_id).eq('status','processing');
        if(updateError)console.error('[notification-dispatch] could not park ambiguous provider response:',updateError.message);
        results.failed++;continue;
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
        if(job.channel==='email'){
          const suppression=await checkEmailSuppression(db,String(payload.to));
          if(suppression!=='clear'){
            const isSuppressed=suppression==='suppressed';
            const patch=isSuppressed
              ? {status:'suppressed',last_error:'email_address_suppressed',locked_at:null,updated_at:new Date().toISOString()}
              : {status:'queued',attempts:Math.max(0,Number(job.attempts)-1),last_error:'suppression_check_unavailable',next_attempt_at:new Date(Date.now()+5*60_000).toISOString(),locked_at:null,updated_at:new Date().toISOString()};
            const {error:suppressionUpdateError}=await db.from('guest_notification_delivery_jobs').update(patch).eq('id',job.job_id).eq('status','processing');
            if(suppressionUpdateError){console.error('[notification-dispatch] could not persist guest email suppression decision:',suppressionUpdateError.message);results.failed++;}
            else if(isSuppressed)results.suppressed++;
            else results.queuedForRetry++;
            continue;
          }
        }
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
          if(job.channel==='email'&&!outcome.reference){
            await db.from('guest_notification_delivery_jobs').update({
              status:'failed',last_error:'provider_submission_reference_missing',
              locked_at:null,updated_at:new Date().toISOString()
            }).eq('id',job.job_id);
            results.failed++;continue;
          }
          const {error:guestSentError}=await db.from('guest_notification_delivery_jobs').update({
            status:'sent',provider_reference:outcome.reference??null,last_error:null,
            sent_at:new Date().toISOString(),locked_at:null,updated_at:new Date().toISOString()
          }).eq('id',job.job_id);
          if(guestSentError){
            console.error('[notification-dispatch] guest provider acceptance persistence failed:',guestSentError.message);
            results.failed++;continue;
          }
          if(job.channel==='email'&&outcome.reference)await replayPendingResendEvents(db,outcome.reference);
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
