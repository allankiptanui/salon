import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { bookBody, pageQuery } from '@/lib/salon-schemas';
import { can } from '@/lib/permissions';
import { sendSalonEmail, salonDateTime, escapeEmailHtml } from '@/lib/email';

// Book. Send an "Idempotency-Key" header (any unique string per click) so retries never double-book.
export async function POST(req: Request) {
  const g = await guard('appointment:book', { limit: 10 });
  if ('res' in g) return g.res;
  const body = bookBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid booking details.');
  const key = req.headers.get('idempotency-key')?.slice(0, 100) ?? null;
  const db = admin();

  // Avoid sending duplicate email when a client retries a booking with the same key.
  let alreadyBooked = false;
  if (key) {
    const { data: existing } = await db.from('appointments').select('id')
      .eq('customer_id', g.s.userId).eq('idempotency_key', key).maybeSingle();
    alreadyBooked = Boolean(existing);
  }

  const { data, error } = await db.rpc('book_appointment', {
    p_customer: g.s.userId, p_service: body.data.serviceId, p_staff: body.data.staffId,
    p_start: body.data.startsAt, p_notes: body.data.notes ?? null, p_key: key
  });
  if (error) return dbFail(error);

  if (!alreadyBooked) {
    const [{ data: appointment }, { data: service }, { data: people }] = await Promise.all([
      db.from('appointments').select('customer_id,staff_id,starts_at').eq('id', data).maybeSingle(),
      db.from('salon_services').select('name').eq('id', body.data.serviceId).maybeSingle(),
      db.from('profiles').select('id,email,full_name').in('id', [g.s.userId, body.data.staffId]),
    ]);

    if (appointment && service) {
      const when = salonDateTime(appointment.starts_at);
      const name = service.name;
      const profiles = people ?? [];
      const customer = profiles.find((p) => p.id === appointment.customer_id);
      const staff = profiles.find((p) => p.id === appointment.staff_id);
      const subject = `Booking received: ${name}`;
      const text = `Your Lilland Salon booking for ${name} is received. Appointment time: ${when}. We will notify you if its status changes.`;
      const html = `<p>Your Lilland Salon booking for <strong>${escapeEmailHtml(name)}</strong> is received.</p><p>Appointment time: ${escapeEmailHtml(when)}.</p><p>We will notify you if its status changes.</p>`;

      const sends = [];
      if (customer?.email) sends.push(sendSalonEmail({ to: customer.email, subject, text, html }));
      if (staff?.email) sends.push(sendSalonEmail({
        to: staff.email,
        subject: `New appointment: ${name}`,
        text: `A new ${name} appointment has been booked for ${when}.`,
        html: `<p>A new <strong>${escapeEmailHtml(name)}</strong> appointment has been booked for ${escapeEmailHtml(when)}.</p>`,
      }));
      if (process.env.SALON_NOTIFICATION_EMAIL) sends.push(sendSalonEmail({
        to: process.env.SALON_NOTIFICATION_EMAIL,
        subject: `New salon booking: ${name}`,
        text: `A new ${name} appointment has been booked for ${when}.`,
        html: `<p>A new <strong>${escapeEmailHtml(name)}</strong> appointment has been booked for ${escapeEmailHtml(when)}.</p>`,
      }));
      await Promise.all(sends);
    }
  }
  return ok({ id: data }, 201);
}

// List. Customers see their own; staff their assigned; managers/admins everything. Paginated.
export async function GET(req: Request) {
  const s = await (await import('@/lib/session')).getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  const q = pageQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const from = (q.page - 1) * q.pageSize;

  let query = admin().from('appointments')
    .select('id,starts_at,ends_at,status,price,payment_status,notes,customer_id,staff_id,salon_services(name)', { count: 'exact' })
    .order('starts_at', { ascending: false }).range(from, from + q.pageSize - 1);
  if (!can(s.role, 'appointment:read_all')) {
    query = s.role === 'staff' ? query.eq('staff_id', s.userId) : query.eq('customer_id', s.userId);
  }
  const { data, count, error } = await query;
  if (error) return fail(500, 'server_error', 'Could not load appointments.');
  return Response.json({ data, page: q.page, pageSize: q.pageSize, total: count ?? 0 });
}
