import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { statusBody } from '@/lib/salon-schemas';
import { rateLimit } from '@/lib/rate-limit';
import { sendSalonEmail, salonDateTime, escapeEmailHtml } from '@/lib/email';

// Change status. The database function enforces WHO may do WHAT and which transitions are legal.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  if (!rateLimit(`${s.userId}:status`, 30, 60_000)) return fail(429, 'rate_limited', 'Too many requests.');
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const body = statusBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid status.');

  const db = admin();
  const { error } = await db.rpc('set_appointment_status', { p_actor: s.userId, p_id: id, p_status: body.data.status });
  if (error) return dbFail(error);

  // Email is best-effort: a provider outage must not undo a valid appointment update.
  const { data: appointment } = await db.from('appointments')
    .select('customer_id,staff_id,starts_at,service_id').eq('id', id).maybeSingle();
  if (appointment) {
    const [{ data: people }, { data: service }] = await Promise.all([
      db.from('profiles').select('id,email,full_name').in('id', [appointment.customer_id, appointment.staff_id]),
      db.from('salon_services').select('name').eq('id', appointment.service_id).maybeSingle(),
    ]);
    const profiles = people ?? [];
    const customer = profiles.find((p) => p.id === appointment.customer_id);
    const staff = profiles.find((p) => p.id === appointment.staff_id);
    const when = salonDateTime(appointment.starts_at);
    const serviceName = service?.name ?? 'your appointment';
    const statusLabel = body.data.status.replace(/_/g, ' ');
    const recipients = new Set<string>();
    if (customer?.email) recipients.add(customer.email);
    if (body.data.status === 'cancelled' && staff?.email) recipients.add(staff.email);
    await Promise.all([...recipients].map((to) => sendSalonEmail({
      to,
      subject: `Appointment ${statusLabel}: ${serviceName}`,
      text: `Your Lilland Salon appointment for ${serviceName} on ${when} is now ${statusLabel}.`,
      html: `<p>Your Lilland Salon appointment for <strong>${escapeEmailHtml(serviceName)}</strong> on ${escapeEmailHtml(when)} is now <strong>${escapeEmailHtml(statusLabel)}</strong>.</p>`,
    })));
  }
  return ok({ id, status: body.data.status });
}
