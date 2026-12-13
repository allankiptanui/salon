import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { syncAppointmentToGoogle } from '@/lib/google-calendar';

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return fail(401,'unauthorized','Please sign in.');
  if (!['manager','admin'].includes(s.role)) return fail(403,'forbidden','Only managers and administrators can decide replacement requests.');
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400,'invalid','Invalid replacement request.');
  const body = z.object({ approve: z.boolean(), note: z.string().trim().max(1000).optional() }).safeParse(await req.json().catch(()=>null));
  if (!body.success) return fail(400,'invalid','Choose approve or reject.');
  const db=admin();
  const {data:before,error:beforeError}=await db.from('appointment_replacement_requests').select('appointment_id').eq('id',id).eq('salon_id',s.salonId).maybeSingle();
  if(beforeError)return dbFail(beforeError);
  const { error } = await db.rpc('decide_appointment_replacement_for_salon', {
    p_actor:s.userId,p_salon:s.salonId,p_request:id,p_approve:body.data.approve,p_note:body.data.note??null
  });
  if (error) {
    const message=String(error.message??'');
    if(message.includes('forbidden')||message.includes('branch_forbidden')) return fail(403,'forbidden','You cannot decide requests for this branch.');
    if(message.includes('consent_required')) return fail(409,'customer_consent_required','Customer consent is required before approval.');
    if(message.includes('slot_unavailable')) return fail(409,'replacement_slot_unavailable','The proposed stylist is no longer available. Return to reception and choose another qualified stylist.');
    if(message.includes('not_open')) return fail(409,'request_not_open','This request has already been decided.');
    if(message.includes('appointment_changed')) return fail(409,'appointment_changed','The original appointment changed; refresh the queue.');
    return dbFail(error);
  }
  if(body.data.approve&&before?.appointment_id){
    const {data:a}=await db.from('appointments').select('customer_id,staff_id').eq('id',before.appointment_id).eq('salon_id',s.salonId).maybeSingle();
    for(const userId of new Set([a?.customer_id,a?.staff_id].filter(Boolean) as string[])){
      try{await syncAppointmentToGoogle(s.salonId,userId,before.appointment_id,'upsert');}
      catch(calendarError){console.error('[google-calendar] replacement sync failed:',calendarError);}
    }
  }
  return ok({id,status:body.data.approve?'approved':'rejected'});
}
