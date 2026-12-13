import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';
import { syncAppointmentToGoogle } from '@/lib/google-calendar';

const schema=z.object({startsAt:z.string().datetime({offset:true}),reason:z.string().trim().max(500).optional()});
export async function POST(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 const {id}=await ctx.params;
 if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid appointment.');
 const b=schema.safeParse(await req.json().catch(()=>null));if(!b.success)return fail(400,'invalid','Choose a valid new appointment time.');
 const db=admin();
 const {data:a,error:aError}=await db.from('appointments').select('customer_id,staff_id,branch_id').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(aError)return dbFail(aError);if(!a)return fail(404,'not_found','Appointment not found.');
 const {data,error}=await db.rpc('reschedule_appointment_for_salon',{p_actor:g.s.userId,p_salon:g.s.salonId,p_appointment:id,p_new_start:b.data.startsAt,p_reason:b.data.reason??(g.s.role==='customer'?'Customer self-service reschedule':'Management reschedule')});
 if(error)return dbFail(error);
 for(const calendarUser of new Set([a.customer_id,a.staff_id].filter(Boolean) as string[])){try{await syncAppointmentToGoogle(g.s.salonId,calendarUser,id,'upsert');}catch(calendarError){console.error('[google-calendar] reschedule sync failed:',calendarError);await db.from('notifications').insert({user_id:calendarUser,salon_id:g.s.salonId,title:'Calendar sync needs attention',body:'An appointment was rescheduled, but Google Calendar could not be updated. Please sync it again from Calendar settings.'});}}
 return ok({id,endsAt:data});
}
