import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const bodySchema=z.object({appointmentId:z.string().uuid(),amount:z.number().int().min(1).max(100000)});

export async function POST(req:Request){
  const g=await authed(); if('res' in g) return g.res;
  if(g.s.role!=='customer') return fail(403,'forbidden','Only customers can submit a tip.');
  const b=bodySchema.safeParse(await req.json().catch(()=>null));
  if(!b.success) return fail(400,'invalid','Enter a cash tip amount in KES.');
  const db=admin();
  const {data:a,error:aError}=await db.from('appointments').select('id,branch_id,staff_id,status,customer_id').eq('id',b.data.appointmentId).eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle();
  if(aError) return dbFail(aError);
  if(!a||a.status!=='completed') return fail(409,'not_completed','Tips can be recorded after the appointment is completed.');
  const {data:tip,error}=await db.from('appointment_tips').insert({
    salon_id:g.s.salonId,branch_id:a.branch_id,appointment_id:a.id,customer_id:g.s.userId,
    staff_id:a.staff_id,amount:b.data.amount,currency:'KES',method:'cash',status:'pending',recorded_by:g.s.userId
  }).select('id').single();
  if(error) return dbFail(error);
  const {error:noticeError}=await db.from('notifications').insert([
    {user_id:a.staff_id,salon_id:g.s.salonId,title:'Customer reported a cash tip',body:'A customer reported a cash tip for a completed appointment. It is awaiting salon reconciliation.'}
  ]);
  if(noticeError) console.error('[tips] stylist notification failed:',noticeError.message);
  return ok({id:tip.id,status:'pending_reconciliation'});
}
