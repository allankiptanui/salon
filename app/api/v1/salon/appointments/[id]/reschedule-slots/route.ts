import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function GET(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 const {id}=await ctx.params;
 if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid appointment.');
 const date=new URL(req.url).searchParams.get('date')??'';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return fail(400,'invalid_date','Choose a valid date.');
 const db=admin();
 const {data:a,error}=await db.from('appointments').select('id,customer_id,branch_id,service_id,staff_id,status').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(error)return dbFail(error);if(!a)return fail(404,'not_found','Appointment not found.');
 if(g.s.role==='customer'&&a.customer_id!==g.s.userId)return fail(403,'forbidden','This is not your appointment.');
 if(g.s.role==='manager'&&!g.s.branchIds.includes(a.branch_id))return fail(403,'branch_forbidden','This appointment belongs to another branch.');
 if(g.s.role==='staff'&&a.staff_id!==g.s.userId)return fail(403,'forbidden','You cannot view availability for another stylist’s appointment.');
 if(!['customer','manager','admin','staff'].includes(g.s.role))return fail(403,'forbidden','You cannot reschedule this appointment.');
 if(a.status==='cancelled'&&!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can check availability for a cancelled appointment.');
 if(!['pending','confirmed','cancelled'].includes(a.status))return fail(409,'invalid_status','This appointment cannot be rescheduled.');
 const {data,error:slotError}=await db.rpc('get_slots_for_salon',{p_salon:g.s.salonId,p_branch:a.branch_id,p_service:a.service_id,p_staff:a.staff_id,p_date:date});
 if(slotError)return dbFail(slotError);
 return ok(Array.isArray(data)?data.map((x:any)=>x.slot):[]);
}
