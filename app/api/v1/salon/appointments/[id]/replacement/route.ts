import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('decline'), reason: z.string().trim().min(8).max(1000) }),
  z.object({ action: z.literal('propose'), requestId: z.string().uuid(), staffId: z.string().uuid() }),
  z.object({ action: z.literal('respond'), requestId: z.string().uuid(), accept: z.boolean() })
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  if (!(await rateLimit(`${s.userId}:appointment-replacement`, 20, 60_000))) return fail(429, 'rate_limited', 'Too many replacement updates.');
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment.');
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Check the replacement request details.');
  const db = admin();
  if (parsed.data.action === 'decline') {
    if (s.role !== 'staff') return fail(403, 'forbidden', 'Only the assigned stylist can request a replacement.');
    const { data, error } = await db.rpc('request_appointment_replacement_for_salon', {
      p_actor: s.userId, p_salon: s.salonId, p_appointment: id, p_reason: parsed.data.reason
    });
    if (error) return replacementError(error);
    return ok({ requestId: data }, 201);
  }
  if (parsed.data.action === 'propose') {
    if (!['receptionist','manager','admin'].includes(s.role)) return fail(403, 'forbidden', 'Reception or management access is required.');
    const { data: request, error: requestError } = await db.from('appointment_replacement_requests')
      .select('id,appointment_id').eq('id',parsed.data.requestId).eq('appointment_id',id).eq('salon_id',s.salonId).maybeSingle();
    if (requestError) return dbFail(requestError);
    if (!request) return fail(404, 'not_found', 'Replacement request not found.');
    const { error } = await db.rpc('propose_appointment_replacement_for_salon', {
      p_actor: s.userId, p_salon: s.salonId, p_request: parsed.data.requestId, p_candidate: parsed.data.staffId
    });
    if (error) return replacementError(error);
    return ok({ requestId: parsed.data.requestId, customerConsent: 'pending' });
  }
  if (s.role !== 'customer') return fail(403, 'forbidden', 'Only the customer who owns the appointment can respond.');
  const { data: request, error: requestError } = await db.from('appointment_replacement_requests')
    .select('id,appointment_id').eq('id',parsed.data.requestId).eq('appointment_id',id).eq('salon_id',s.salonId).maybeSingle();
  if (requestError) return dbFail(requestError);
  if (!request) return fail(404, 'not_found', 'Replacement request not found.');
  const { error } = await db.rpc('respond_appointment_replacement_for_salon', {
    p_actor: s.userId, p_salon: s.salonId, p_request: parsed.data.requestId, p_accept: parsed.data.accept
  });
  if (error) return replacementError(error);
  return ok({ requestId: parsed.data.requestId, customerStatus: parsed.data.accept ? 'accepted' : 'declined' });
}

function replacementError(error: { message?: string; code?: string }) {
  const message = String(error.message ?? '');
  if (message.includes('forbidden') || message.includes('branch_forbidden')) return fail(403, 'forbidden', 'You do not have access to this appointment or branch.');
  if (message.includes('not_found')) return fail(404, 'not_found', 'Appointment or replacement request not found.');
  if (message.includes('window_closed')) return fail(409, 'replacement_window_closed', 'A replacement can only be proposed within 90 minutes of the booking being received and at least 60 minutes before its start.');
  if (message.includes('slot_unavailable')) return fail(409, 'replacement_slot_unavailable', 'That stylist is not available for the original appointment time.');
  if (message.includes('qualified')) return fail(409, 'replacement_not_qualified', 'Choose an active stylist assigned to this branch and service.');
  if (message.includes('consent_required')) return fail(409, 'customer_consent_required', 'The customer must accept the proposed replacement before manager approval.');
  if (message.includes('request_not_open') || message.includes('already_open')) return fail(409, 'replacement_not_open', 'This replacement request has already changed or is no longer open.');
  if (message.includes('appointment_changed')) return fail(409, 'appointment_changed', 'The original appointment changed. Refresh before continuing.');
  if (message.includes('appointment_not_eligible')) return fail(409, 'appointment_not_eligible', 'Only an upcoming confirmed or pending appointment can be considered.');
  return dbFail(error);
}
