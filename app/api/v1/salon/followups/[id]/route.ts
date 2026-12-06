import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema=z.object({
 action:z.enum(['ask_stylist','ask_manager','respond_stylist','resolve']),
 note:z.string().trim().min(4).max(500)
});

export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 const {id}=await ctx.params;
 if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid follow-up.');
 const b=schema.safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Provide a clear follow-up note.');
 if(!['staff','manager','admin'].includes(g.s.role))return fail(403,'forbidden','You cannot update this follow-up.');
 if(g.s.role==='staff'&&b.data.action!=='respond_stylist')return fail(403,'forbidden','Staff can only respond to a clarification request addressed to them.');
 const db=admin();
 const {data:f,error}=await db.from('appointment_followups').select('id,branch_id,appointment_id,followup_type,status,assigned_to').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(error)return dbFail(error);
 if(!f)return fail(404,'not_found','Follow-up not found.');
 if(g.s.role==='manager'&&!g.s.branchIds.includes(f.branch_id))return fail(403,'branch_forbidden','This follow-up belongs to another branch.');
 const {data:a,error:aError}=await db.from('appointments').select('customer_id,staff_id').eq('id',f.appointment_id).eq('salon_id',g.s.salonId).maybeSingle();
 if(aError)return dbFail(aError);
 if(!a)return fail(404,'not_found','Appointment not found.');
 const {data:branchAssignments}=await db.from('salon_branch_assignments').select('user_id').eq('salon_id',g.s.salonId).eq('branch_id',f.branch_id).eq('active',true);
 const assignedIds=(branchAssignments??[]).map((x:any)=>x.user_id);
 const {data:managerRows}=assignedIds.length?await db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId).eq('role','manager').eq('active',true).in('user_id',assignedIds):{data:[] as any[]};
 const managerIds=(managerRows??[]).map((x:any)=>x.user_id);
 if(b.data.action==='respond_stylist'){
  if(g.s.role!=='staff'||f.followup_type!=='stylist_decline'||f.status!=='awaiting_stylist'||a.staff_id!==g.s.userId)return fail(403,'forbidden','Only the stylist assigned to this decline can respond.');
  const {error:uError}=await db.from('appointment_followups').update({status:'awaiting_manager',reason:b.data.note,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  if(managerIds.length){const {error:nError}=await db.from('notifications').insert(managerIds.map((user_id:string)=>({user_id,salon_id:g.s.salonId,title:'Stylist clarification received',body:b.data.note})));if(nError)return dbFail(nError);}
 }else if(b.data.action==='ask_stylist'){
  if(g.s.role!=='manager'||f.followup_type!=='stylist_decline')return fail(403,'forbidden','Only the branch manager can request clarification from a stylist.');
  const {error:uError}=await db.from('appointment_followups').update({status:'awaiting_stylist',reason:b.data.note,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  const {error:nError}=await db.from('notifications').insert({user_id:a.staff_id,salon_id:g.s.salonId,title:'Manager requested clarification',body:b.data.note});
  if(nError)return dbFail(nError);
 }else if(b.data.action==='ask_manager'){
  if(g.s.role!=='admin')return fail(403,'forbidden','Only an admin can request a manager explanation.');
  const {error:uError}=await db.from('appointment_followups').update({status:'awaiting_manager',reason:b.data.note,updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  if(managerIds.length){const {error:uError}=await db.from('appointment_followups').update({assigned_to:managerIds[0],updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);if(uError)return dbFail(uError);const {error:nError}=await db.from('notifications').insert(managerIds.map((user_id:string)=>({user_id,salon_id:g.s.salonId,title:'Admin requested follow-up explanation',body:b.data.note})));if(nError)return dbFail(nError);}
 }else{
  const {error:uError}=await db.from('appointment_followups').update({status:'resolved',resolution:b.data.note,resolved_by:g.s.userId,resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id).eq('salon_id',g.s.salonId);
  if(uError)return dbFail(uError);
  const {error:nError}=await db.from('notifications').insert({user_id:a.customer_id,salon_id:g.s.salonId,title:'Salon follow-up completed',body:'The salon has reviewed your appointment cancellation/decline. Contact the branch if you need further assistance.'});
  if(nError)console.error('[followup] customer notification failed:',nError.message);
 }
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'appointment.followup.'+b.data.action,entity:'appointment_followup',entity_id:id,meta:{note:b.data.note,appointment_id:f.appointment_id}});
 return ok({id,action:b.data.action});
}
