import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';
import { syncAppointmentToGoogle } from '@/lib/google-calendar';

const bodySchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(8).max(500)
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('appointment:update_any', { limit: 10 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment.');
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Choose a future start time and provide a reason.');
  const { data, error } = await admin().rpc('manager_reactivate_appointment_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_appointment: id,
    p_new_start: body.data.startsAt, p_reason: body.data.reason
  });
  if (error) return dbFail(error);
  const {data:appointment}=await admin().from('appointments').select('customer_id,staff_id,status').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
  if(appointment?.status==='confirmed'){
    for(const calendarUser of new Set([appointment.customer_id,appointment.staff_id].filter(Boolean) as string[])){try{await syncAppointmentToGoogle(g.s.salonId,calendarUser,id,'upsert');}catch(calendarError){console.error('[google-calendar] reactivation sync failed:',calendarError);await admin().from('notifications').insert({user_id:calendarUser,salon_id:g.s.salonId,title:'Calendar sync needs attention',body:'A restored appointment could not be added to Google Calendar. Please reconnect or sync it from Calendar settings.'});}}
  }
  return ok({ id, endsAt: data });
}
