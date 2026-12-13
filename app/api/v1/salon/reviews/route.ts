import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, guard, dbFail } from '@/lib/api';

const reviewSchema=z.object({appointmentId:z.string().uuid(),rating:z.number().int().min(1).max(5),comment:z.string().trim().max(1200).optional().default('')});
export async function POST(req:Request){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Only customers can review their completed appointments.');
 const b=reviewSchema.safeParse(await req.json().catch(()=>null));if(!b.success)return fail(400,'invalid','Choose a rating from 1 to 5.');
 const db=admin();
 const {data:a,error:aError}=await db.from('appointments').select('id,staff_id,service_id,status,customer_id').eq('id',b.data.appointmentId).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle();
 if(aError)return dbFail(aError);if(!a||a.status!=='completed')return fail(409,'not_completed','Only completed appointments can be reviewed.');
 const {data:review,error}=await db.from('appointment_reviews').insert({salon_id:g.s.salonId,appointment_id:a.id,customer_id:g.s.userId,staff_id:a.staff_id,service_id:a.service_id,rating:b.data.rating,comment:b.data.comment||null}).select('id').single();
 if(error)return dbFail(error);
 const {error:nError}=await db.from('notifications').insert({user_id:a.staff_id,salon_id:g.s.salonId,title:'New verified customer review',body:'A customer submitted a review for a completed service. It will appear in public quality metrics after moderation.'});
 if(nError)console.error('[reviews] staff notification failed:',nError.message);
 return ok({id:review.id,status:'pending'});
}

export async function PATCH(req:Request){
 const g=await guard('customer:read_all',{limit:30});if('res' in g)return g.res;
 const b=z.object({id:z.string().uuid(),status:z.enum(['published','hidden'])}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid review moderation request.');
 const db=admin();
 const {data:r,error:rError}=await db.from('appointment_reviews').select('id,staff_id,customer_id,appointment_id,appointments!appointment_reviews_appointment_id_fkey(branch_id)').eq('id',b.data.id).eq('salon_id',g.s.salonId).maybeSingle();
 if(rError)return dbFail(rError);if(!r)return fail(404,'not_found','Review not found.');
 const branchId=(r.appointments as any)?.branch_id;
 if(g.s.role==='manager'&&(!branchId||!g.s.branchIds.includes(branchId)))return fail(403,'branch_forbidden','This review belongs to another branch.');
 const {error}=await db.from('appointment_reviews').update({status:b.data.status,moderated_by:g.s.userId,moderated_at:new Date().toISOString()}).eq('id',r.id).eq('salon_id',g.s.salonId);
 if(error)return dbFail(error);
 await db.from('notifications').insert({user_id:r.customer_id,salon_id:g.s.salonId,title:'Your service review was moderated',body:b.data.status==='published'?'Your verified review is now published.':'Your review is hidden from public display.'});
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'review.'+b.data.status,entity:'appointment_review',entity_id:r.id,meta:{appointment_id:r.appointment_id,branch_id:branchId}});
 return ok({id:r.id,status:b.data.status});
}
