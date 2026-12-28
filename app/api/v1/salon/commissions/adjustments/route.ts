import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const createSchema=z.object({ledgerId:z.string().uuid(),amount:z.number().int().refine(x=>x!==0),type:z.enum(['adjustment','reversal']),reason:z.string().trim().min(5).max(500),idempotencyKey:z.string().min(8).max(100)});
const decisionSchema=z.object({adjustmentId:z.string().uuid(),decision:z.enum(['approved','rejected','paid']),note:z.string().trim().max(500).optional(),payoutMethod:z.enum(['cash','bank','other']).optional(),payoutReference:z.string().trim().min(3).max(120).optional(),idempotencyKey:z.string().trim().min(8).max(100)}).superRefine((v,ctx)=>{if(v.decision==='paid'&&(!v.payoutMethod||!v.payoutReference))ctx.addIssue({code:'custom',message:'Payout method and reference are required.'});if(v.decision==='rejected'&&(v.note??'').trim().length<8)ctx.addIssue({code:'custom',message:'A rejection reason is required.'});});

export async function POST(req:Request){
 const s=await getSession();if(!s)return fail(401,'unauthorized','Please sign in.');
 if(!['manager','admin'].includes(s.role))return fail(403,'forbidden','Only managers and administrators can request commission adjustments.');
 if(!(await rateLimit(`${s.userId}:commission-adjustment`,15,60_000)))return fail(429,'rate_limited','Too many adjustment requests.');
 const p=createSchema.safeParse(await req.json().catch(()=>null));if(!p.success)return fail(400,'invalid','Check the adjustment details.');
 if(p.data.type==='reversal'&&p.data.amount>=0)return fail(400,'invalid_reversal','A reversal must be a negative amount.');
 const {data,error}=await admin().rpc('record_staff_commission_adjustment_for_salon',{
  p_actor:s.userId,p_salon:s.salonId,p_ledger:p.data.ledgerId,p_amount:p.data.amount,
  p_type:p.data.type,p_reason:p.data.reason,p_idempotency_key:p.data.idempotencyKey
 });
 if(error){
  const m=error.message??'';
  if(m.includes('idempotency_key_conflict'))return fail(409,'idempotency_key_conflict','This adjustment key was already used with different commission details.');
  if(m.includes('forbidden'))return fail(403,'branch_forbidden','You cannot adjust commissions for this branch.');
  if(m.includes('not_found'))return fail(404,'not_found','Commission entry not found.');
  if(m.includes('commission_reversal_exceeds_accrual'))return fail(409,'reversal_exceeds_accrual','The reversal exceeds the remaining accrued commission.');
  if(m.includes('invalid_commission_adjustment'))return fail(400,'invalid_adjustment','Provide a valid amount, type and reason.');
  return fail(500,'adjustment_failed','Could not record the adjustment.');
 }
 return ok({adjustmentId:data,status:'pending'},201);
}

export async function PATCH(req:Request){
 const s=await getSession();if(!s)return fail(401,'unauthorized','Please sign in.');
 if(!['manager','admin'].includes(s.role))return fail(403,'forbidden','Only management can decide commission adjustments.');
 const p=decisionSchema.safeParse(await req.json().catch(()=>null));if(!p.success)return fail(400,'invalid','Check the adjustment decision and request key.');
 const db=admin();
 if(p.data.decision==='paid'){
  if(s.role!=='admin')return fail(403,'admin_required','Only an administrator can record commission payouts.');
  const {data:entry,error:loadError}=await db.from('staff_commission_adjustments').select('id,branch_id,status').eq('id',p.data.adjustmentId).eq('salon_id',s.salonId).maybeSingle();
  if(loadError)return fail(500,'adjustment_unavailable','Could not load the adjustment.');
  if(!entry)return fail(404,'not_found','Adjustment not found.');
  const {data:payoutId,error:payoutError}=await db.rpc('record_staff_commission_payout_for_salon',{
   p_actor:s.userId,p_salon:s.salonId,p_ledger:null,p_adjustment:entry.id,
   p_method:p.data.payoutMethod,p_reference:p.data.payoutReference,p_idempotency_key:p.data.idempotencyKey
  });
  if(payoutError){
   const m=payoutError.message??'';
   if(m.includes('payout_idempotency_conflict'))return fail(409,'idempotency_key_conflict','This payout key was already used with different payout details.');
   if(m.includes('payout_already_recorded'))return fail(409,'payout_already_recorded','This commission adjustment already has a recorded payout.');
   if(m.includes('invalid_payout_transition'))return fail(409,'invalid_transition','Adjustment must be approved before payout or recovery.');
   if(m.includes('invalid_payout_details'))return fail(400,'invalid_payout','Provide a valid payout method and reference.');
   if(m.includes('cash_drawer_not_open'))return fail(409,'cash_drawer_not_open','Open the branch cash drawer before recording a cash recovery, or choose bank/other.');
   if(m.includes('forbidden'))return fail(403,'forbidden','Only an active salon administrator can record this payout.');
   return fail(500,'payout_failed','Could not record the adjustment payout.');
  }
  return ok({id:entry.id,payoutId,status:'paid'});
 }
 const {data:status,error}=await db.rpc('decide_staff_commission_adjustment_for_salon',{
  p_actor:s.userId,p_salon:s.salonId,p_adjustment:p.data.adjustmentId,
  p_decision:p.data.decision,p_note:p.data.note??'',p_idempotency_key:p.data.idempotencyKey
 });
 if(error){
  const m=String(error.message??'');
  if(m.includes('commission_adjustment_decision_idempotency_conflict'))return fail(409,'idempotency_key_conflict','This decision key was already used with different adjustment details.');
  if(m.includes('self_approval_forbidden'))return fail(403,'self_approval_forbidden','A different manager or administrator must review the adjustment.');
  if(m.includes('invalid_commission_adjustment_transition'))return fail(409,'invalid_transition','The adjustment is no longer awaiting a decision.');
  if(m.includes('not_found'))return fail(404,'not_found','Adjustment not found.');
  if(m.includes('forbidden'))return fail(403,'branch_forbidden','You are not authorised to review this branch adjustment.');
  if(m.includes('invalid_commission_adjustment_decision'))return fail(400,'invalid_decision','Provide a valid decision, request key and rejection reason.');
  return fail(500,'adjustment_decision_failed','Could not record the adjustment decision.');
 }
 return ok({id:p.data.adjustmentId,status});
}
