import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const schema=z.object({appointmentId:z.string().uuid(),ruleId:z.string().uuid(),reason:z.string().trim().min(5).max(500),idempotencyKey:z.string().min(8).max(100)});

export async function POST(req:Request){
  const s=await getSession();
  if(!s)return fail(401,'unauthorized','Please sign in.');
  if(!['manager','admin'].includes(s.role))return fail(403,'forbidden','Only managers and administrators may authorize discounts.');
  if(!(await rateLimit(`${s.userId}:discount-apply`,10,60_000)))return fail(429,'rate_limited','Too many discount requests.');
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid','Provide an appointment, eligible rule, reason and unique request key.');
  const {data,error}=await admin().rpc('apply_appointment_discount_for_salon',{
    p_actor:s.userId,p_salon:s.salonId,p_appointment:parsed.data.appointmentId,
    p_rule:parsed.data.ruleId,p_reason:parsed.data.reason,p_idempotency_key:parsed.data.idempotencyKey
  });
  if(error){
    const m=error.message??'';
    if(m.includes('forbidden'))return fail(403,'branch_forbidden','You cannot authorize discounts for this branch.');
    if(m.includes('not_found'))return fail(404,'not_found','Appointment not found.');
    if(m.includes('discount_rule_unavailable'))return fail(409,'discount_rule_unavailable','This discount rule is inactive, expired or outside the appointment scope.');
    if(m.includes('discount_already_applied'))return fail(409,'discount_already_applied','A discount has already been applied to this appointment.');
    if(m.includes('payment_already_received'))return fail(409,'payment_already_received','A discount cannot be applied after a successful payment.');
    if(m.includes('appointment_not_discountable'))return fail(409,'appointment_not_discountable','Only pending or confirmed appointments can receive a discount.');
    if(m.includes('idempotency_key_conflict'))return fail(409,'idempotency_key_conflict','This request key was already used for another discount.');
    if(m.includes('discount_amount_invalid'))return fail(409,'discount_amount_invalid','The rule would reduce the appointment to zero or less.');
    if(m.includes('invalid_discount_reason'))return fail(400,'invalid_reason','Provide a reason of at least five characters.');
    console.error('[discount-apply]',m);
    return fail(500,'discount_failed','The discount could not be applied.');
  }
  return ok({discountId:data},201);
}
