import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { statusBody } from '@/lib/salon-schemas';
import { rateLimit } from '@/lib/rate-limit';
import { syncAppointmentToGoogle } from '@/lib/google-calendar';

// Change status. The database function enforces WHO may do WHAT (customer: cancel own >2h ahead;
// stylist: own appointments; manager/admin: any) and which transitions are legal.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  if (!(await rateLimit(`${s.userId}:status`, 30, 60_000))) return fail(429, 'rate_limited', 'Too many requests.');
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const body = statusBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid status.');

  if (body.data.status === 'cancelled' && s.role === 'staff' && (body.data.reason ?? '').trim().length < 8) {
    return fail(400, 'reason_required', 'A stylist decline requires a reason of at least 8 characters.');
  }
  const db = admin();
  const { error } = body.data.status === 'cancelled'
    ? await db.rpc('set_appointment_status_with_reason_for_salon', {
        p_actor: s.userId, p_salon: s.salonId, p_id: id,
        p_status: body.data.status, p_reason: body.data.reason ?? null
      })
    : await db.rpc('set_appointment_status_for_salon', {
        p_actor: s.userId, p_salon: s.salonId, p_id: id, p_status: body.data.status
      });
  if (error) return dbFail(error);
  if (body.data.status === 'confirmed' || body.data.status === 'cancelled') {
    const { data: calendarAppointment } = await db.from('appointments').select('customer_id,staff_id').eq('id',id).eq('salon_id',s.salonId).maybeSingle();
    for (const calendarUser of new Set([calendarAppointment?.customer_id,calendarAppointment?.staff_id].filter(Boolean) as string[])) {
      try { await syncAppointmentToGoogle(s.salonId,calendarUser,id,body.data.status==='cancelled'?'delete':'upsert'); }
      catch (calendarError) { console.error('[google-calendar] appointment status sync failed:',calendarError); await db.from('notifications').insert({user_id:calendarUser,salon_id:s.salonId,title:'Calendar sync needs attention',body:'An appointment changed, but Google Calendar could not be updated. Reconnect Calendar settings or sync the appointment again.'}); }
    }
  }
  return ok({ id, status: body.data.status });
}
