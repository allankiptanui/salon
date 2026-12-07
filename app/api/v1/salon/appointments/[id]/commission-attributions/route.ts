import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const schema=z.object({serviceId:z.string().uuid(),staffId:z.string().uuid(),grossAmount:z.number().int().min(0).max(1000000),reason:z.string().trim().min(5).max(500)});

export async function GET(_req:Request,ctx:{params:Promise<{id:string}>}){
 const s=await getSession();if(!s)return fail(401,'unauthorized','Please sign in.');
 if(!['manager','admin'].includes(s.role))return fail(403,'forbidden','Only management can view service attribution.');
 const {id}=await ctx.params;
 const {data:appointment,error:appointmentError}=await admin().from('appointments').select('id,branch_id').eq('id',id).eq('salon_id',s.salonId).maybeSingle();
 if(appointmentError)return dbFail(appointmentError);if(!appointment)return fail(404,'not_found','Appointment not found.');
 if(s.role==='manager'&&!s.branchIds.includes(appointment.branch_id))return fail(403,'branch_forbidden','This appointment is outside your assigned branches.');
 const {data,error}=await admin().from('appointment_service_attributions').select('id,service_id,staff_id,gross_amount,reason,created_at').eq('salon_id',s.salonId).eq('appointment_id',id).order('created_at');
 if(error)return dbFail(error);return ok(data??[]);
}

export async function POST(req:Request,ctx:{params:Promise<{id:string}>}){
 const s=await getSession();if(!s)return fail(401,'unauthorized','Please sign in.');
 if(!['manager','admin'].includes(s.role))return fail(403,'forbidden','Only managers and administrators may record service attribution.');
 if(!(await rateLimit(`${s.userId}:commission-attribution`,20,60_000)))return fail(429,'rate_limited','Too many attribution updates.');
 const {id}=await ctx.params;if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid appointment ID.');
 const p=schema.safeParse(await req.json().catch(()=>null));if(!p.success)return fail(400,'invalid','Check the service attribution details.');
 const {data,error}=await admin().rpc('record_appointment_service_attribution_for_salon',{
  p_actor:s.userId,p_salon:s.salonId,p_appointment:id,p_service:p.data.serviceId,
  p_staff:p.data.staffId,p_gross_amount:p.data.grossAmount,p_reason:p.data.reason
 });
 if(error){
  const m=error.message??'';
  if(m.includes('forbidden'))return fail(403,'branch_forbidden','You cannot manage attribution for this branch.');
  if(m.includes('not_found'))return fail(404,'not_found','Appointment not found.');
  if(m.includes('appointment_locked'))return fail(409,'appointment_locked','Attribution cannot change after completion or cancellation.');
  if(m.includes('service_unavailable'))return fail(400,'service_unavailable','The service is not active at this branch.');
  if(m.includes('staff_service_unavailable'))return fail(400,'staff_service_unavailable','The stylist is not active or is not assigned to this service at this branch.');
  if(m.includes('commission_attribution_overflow'))return fail(409,'attribution_overflow','Service allocations exceed the appointment gross value.');
  if(m.includes('invalid_commission_attribution'))return fail(400,'invalid_attribution','Provide a valid amount and reason.');
  return dbFail(error);
 }
 return ok({attributionId:data});
}
