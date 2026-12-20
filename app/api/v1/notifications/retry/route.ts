import {z} from 'zod';
import {admin} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {fail,ok} from '@/lib/api';
import {getSession} from '@/lib/session';

export async function POST(req:Request){
 const p=z.object({jobId:z.string().uuid(),jobType:z.enum(['user','guest','independent']).default('user')}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return fail(400,'invalid','Provide a valid delivery job ID.');

 if(p.data.jobType==='independent'){
  const supabase=await createClient();
  const {data:claimsData}=await supabase.auth.getClaims();
  const actorId=claimsData?.claims?.sub;
  if(typeof actorId!=='string')return fail(401,'unauthorized','Please sign in.');
  const db=admin();
  const {data:profile,error:profileError}=await db.from('profiles')
   .select('suspended_at,deleted_at').eq('id',actorId).maybeSingle();
  if(profileError)return fail(500,'identity_unavailable','Could not verify the signed-in account.');
  if(!profile||profile.suspended_at||profile.deleted_at)return fail(401,'unauthorized','Please sign in.');

  const {data:independent,error:independentLoadError}=await db.from('independent_notification_delivery_jobs')
   .select('id,status,provider_account_id,channel,appointment_id')
   .eq('id',p.data.jobId).maybeSingle();
  if(independentLoadError)return fail(500,'queue_unavailable','Could not load the independent delivery job.');
  if(!independent)return fail(404,'not_found','Independent delivery job not found.');
  const {data:providerMembership,error:membershipError}=await db.from('provider_account_memberships')
   .select('id,role')
   .eq('provider_account_id',independent.provider_account_id)
   .eq('user_id',actorId)
   .eq('active',true)
   .in('role',['owner','admin'])
   .maybeSingle();
  if(membershipError)return fail(500,'provider_access_unavailable','Could not verify provider account access.');
  if(!providerMembership)return fail(403,'provider_access_required','Only an active owner or administrator of this provider account can retry its delivery jobs.');
  if(!['failed','suppressed'].includes(independent.status))return fail(409,'invalid_transition','Only failed or suppressed independent jobs can be retried.');
  const {data:retried,error:retryError}=await db.from('independent_notification_delivery_jobs')
   .update({status:'queued',attempts:0,next_attempt_at:new Date().toISOString(),locked_at:null,last_error:null,updated_at:new Date().toISOString()})
   .eq('id',independent.id).eq('provider_account_id',independent.provider_account_id).in('status',['failed','suppressed']).select('id').maybeSingle();
  if(retryError)return fail(500,'retry_failed','Could not retry the independent delivery job.');
  if(!retried)return fail(409,'concurrent_update','The independent delivery job changed before it could be retried.');
  await db.from('provider_account_events').insert({actor_user_id:actorId,provider_account_id:independent.provider_account_id,event_type:'notification.independent_delivery.retry_requested',event_data:{job_id:independent.id,channel:independent.channel,appointment_id:independent.appointment_id}});
  return ok({jobId:independent.id,status:'queued',jobType:'independent'});
 }

 const s=await getSession();if(!s)return fail(401,'unauthorized','Please sign in.');
 if(s.role!=='admin')return fail(403,'admin_required','Only an administrator can retry delivery jobs.');
 const db=admin();
 if(p.data.jobType==='guest'){
  const {data:guest,error:guestLoadError}=await db.from('guest_notification_delivery_jobs').select('id,status,salon_id,channel').eq('id',p.data.jobId).eq('salon_id',s.salonId).maybeSingle();
  if(guestLoadError)return fail(500,'queue_unavailable','Could not load the guest delivery job.');
  if(!guest)return fail(404,'not_found','Guest delivery job not found.');
  if(!['failed','suppressed'].includes(guest.status))return fail(409,'invalid_transition','Only failed or suppressed guest jobs can be retried.');
  const {data:retried,error:retryError}=await db.from('guest_notification_delivery_jobs').update({status:'queued',attempts:0,next_attempt_at:new Date().toISOString(),locked_at:null,last_error:null,updated_at:new Date().toISOString()}).eq('id',guest.id).eq('salon_id',s.salonId).in('status',['failed','suppressed']).select('id').maybeSingle();
  if(retryError)return fail(500,'retry_failed','Could not retry the guest delivery job.');
  if(!retried)return fail(409,'concurrent_update','The guest delivery job changed before it could be retried.');
  await db.from('audit_logs').insert({actor_id:s.userId,salon_id:s.salonId,action:'notification.guest_delivery.retry',entity:'guest_notification_delivery_job',entity_id:guest.id,meta:{channel:guest.channel}});
  return ok({jobId:guest.id,status:'queued',jobType:'guest'});
 }
 const {data:job,error:loadError}=await db.from('notification_delivery_jobs').select('id,status,salon_id,channel,notification_id').eq('id',p.data.jobId).eq('salon_id',s.salonId).maybeSingle();
 if(loadError)return fail(500,'queue_unavailable','Could not load the delivery job.');
 if(!job)return fail(404,'not_found','Delivery job not found.');
 if(!['failed','suppressed'].includes(job.status))return fail(409,'invalid_transition','Only failed or suppressed jobs can be retried.');
 const {data,error}=await db.from('notification_delivery_jobs').update({status:'queued',attempts:0,next_attempt_at:new Date().toISOString(),locked_at:null,last_error:null,updated_at:new Date().toISOString()}).eq('id',job.id).eq('salon_id',s.salonId).in('status',['failed','suppressed']).select('id').maybeSingle();
 if(error)return fail(500,'retry_failed','Could not queue the delivery job.');
 if(!data)return fail(409,'concurrent_update','The delivery job changed before it could be retried.');
 await db.from('audit_logs').insert({actor_id:s.userId,salon_id:s.salonId,action:'notification.delivery.retry',entity:'notification_delivery_job',entity_id:job.id,meta:{channel:job.channel,notification_id:job.notification_id}});
 return ok({jobId:job.id,status:'queued'});
}
