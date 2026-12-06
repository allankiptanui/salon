import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema=z.object({
 action:z.enum(['ask_stylist','ask_manager','resolve']),
 note:z.string().trim().min(4).max(500)
});

export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 const {id}=await ctx.params;
 if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid follow-up.');
 const b=schema.safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Provide a clear follow-up note.');
 if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can update follow-ups.');
 const db=admin();
 const {data:f,error}=await db.from('appointment_followups').select('id,branch_id,appointment_id,followup_type,status,assigned_to').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(error)return dbFail(error);
 if(!f)return fail(404,'not_found','Follow-up not found.');
 if(g.s.role==='manager'&&!g.s.branchIds.includes(f.branch_id))return fail(403,'branch_forbidden','This follow-up belongs to another branch.');
 const {data:a,error:aError}=await db.from('appointments').select('customer_id,staff_id').eq('id',f.appointment_id).eq('salon_id',g.s.salonId).maybeSingle();
 if(aError)return dbFail(aError);
 if(!a)return fail(404,'not_found','Appointment not found.');
 if(b.data.action==='ask_stylist'){
  if(g.s.role!=='manager'||f.followup_type!=='stylist_decline')return fail(403,'forbidden','Only the branch manager can request clarification from a stylist.');
  const {error:uError}=await db.from('appointment_followups').update({status:'awaiting_stylist',reason:b.data.note,assigned_to:a.staff_id,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  const {error:nError}=await db.from('notifications').insert({user_id:a.staff_id,salon_id:g.s.salonId,title:'Manager requested clarification',body:b.data.note});
  if(nError)return dbFail(nError);
 }else if(b.data.action==='ask_manager'){
  if(g.s.role!=='admin')return fail(403,'forbidden','Only an admin can request a manager explanation.');
  const {error:uError}=await db.from('appointment_followups').update({status:'awaiting_manager',reason:b.data.note,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  if(f.assigned_to){const {error:nError}=await db.from('notifications').insert({user_id:f.assigned_to,salon_id:g.s.salonId,title:'Admin requested follow-up explanation',body:b.data.note});if(nError)return dbFail(nError);}
 }else{
  const {error:uError}=await db.from('appointment_followups').update({status:'resolved',resolution:b.data.note,resolved_by:g.s.userId,resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  const {error:nError}=await db.from('notifications').insert({user_id:a.customer_id,salon_id:g.s.salonId,title:'Salon follow-up completed',body:'The salon has reviewed your appointment cancellation/decline. Contact the branch if you need further assistance.'});
  if(nError)console.error('[followup] customer notification failed:',nError.message);
 }
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'appointment.followup.'+b.data.action,entity:'appointment_followup',entity_id:id,meta:{note:b.data.note,appointment_id:f.appointment_id}});
 return ok({id,action:b.data.action});
}
