import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const bodySchema=z.object({
  appointmentId:z.string().uuid(),
  amount:z.number().int().min(1).max(100000),
  idempotencyKey:z.string().trim().min(8).max(100)
});

export async function POST(req:Request){
  const g=await authed(); if('res' in g) return g.res;
  if(g.s.role!=='customer') return fail(403,'forbidden','Only customers can submit a tip.');
  const b=bodySchema.safeParse(await req.json().catch(()=>null));
  if(!b.success) return fail(400,'invalid','Enter a cash tip amount in KES and a valid request key.');
  const {data,error}=await admin().rpc('submit_customer_tip_for_salon',{
    p_actor:g.s.userId,p_salon:g.s.salonId,p_appointment:b.data.appointmentId,
    p_amount:b.data.amount,p_idempotency_key:b.data.idempotencyKey
  });
  if(error){
    const m=String(error.message??'');
    if(m.includes('tip_submission_idempotency_conflict'))return fail(409,'idempotency_key_conflict','This request key was already used with different tip details.');
    if(m.includes('appointment_not_completed'))return fail(409,'not_completed','Tips can be recorded after the appointment is completed.');
    if(m.includes('appointment_tips_one_active_customer_tip')||m.includes('duplicate key'))return fail(409,'active_tip_exists','A tip is already active for this appointment.');
    if(m.includes('not_found'))return fail(404,'not_found','Completed appointment not found.');
    if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised to report a tip for this salon.');
    if(m.includes('invalid_tip_submission'))return fail(400,'invalid','Enter a valid cash tip amount and request key.');
    return dbFail(error);
  }
  return ok({id:data,status:'pending_reconciliation'});
}
