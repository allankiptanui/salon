import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const schema = z.object({
  branchId: z.string().uuid(),
  customerName: z.string().trim().min(2).max(80),
  recipientName: z.string().trim().min(2).max(80),
  recipientAge: z.number().int().min(0).max(120),
  phone: z.string().trim().min(9).max(24),
  serviceId: z.string().uuid(),
  staffId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true }),
  notes: z.string().trim().max(300).optional().default('')
});

function normalizeKenyanPhone(raw: string) {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return { canonical: digits, local: `0${digits.slice(3)}` };
  if (digits.startsWith('0') && digits.length === 10) return { canonical: `254${digits.slice(1)}`, local: digits };
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) return { canonical: `254${digits}`, local: `0${digits}` };
  return null;
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['receptionist','manager','admin'].includes(session.role)) return fail(403, 'forbidden', 'Only reception, managers and administrators can create walk-in bookings.');
  if (!(await rateLimit(`${session.userId}:walk-in-booking`, 10, 60_000))) return fail(429, 'rate_limited', 'Too many walk-in bookings. Try again shortly.');
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Check the customer, service, stylist and walk-in time.');
  const input = parsed.data;
  if (!session.branchIds.includes(input.branchId)) return fail(403, 'branch_forbidden', 'You cannot create walk-ins outside your assigned branches.');
  const idempotencyKey = req.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) return fail(400, 'invalid_idempotency_key', 'Provide an Idempotency-Key header.');
  const phone = normalizeKenyanPhone(input.phone);
  if (!phone) return fail(400, 'invalid_phone', 'Enter a valid Kenyan mobile number, for example 0712345678 or +254712345678.');

  const db = admin();
  const { data: branch, error: branchError } = await db.from('salon_branches').select('id')
    .eq('id',input.branchId).eq('salon_id',session.salonId).eq('active',true).maybeSingle();
  if (branchError) return fail(500, 'branch_unavailable', 'Could not verify the branch.');
  if (!branch) return fail(404, 'branch_not_found', 'Branch not found.');

  const candidates = [phone.canonical, `+${phone.canonical}`, phone.local];
  const { data: profiles, error: profileError } = await db.from('profiles').select('id,role')
    .in('phone',candidates).is('deleted_at',null).limit(5);
  if (profileError) return fail(500, 'customer_lookup_failed', 'Could not look up the walk-in customer.');
  if ((profiles ?? []).length > 1) return fail(409, 'duplicate_customer_phone', 'More than one customer profile uses this phone number. Ask an administrator to resolve the duplicate before creating the walk-in.');
  let customerId = profiles?.[0]?.id as string | undefined;
  let createdGuest = false;

  if (customerId) {
    if (profiles?.[0]?.role && profiles[0].role !== 'customer') {
      return fail(409, 'customer_is_staff', 'That phone number belongs to a salon team member. Use a customer contact number.');
    }
    const { data: membership, error: membershipError } = await db.from('salon_memberships')
      .select('role').eq('salon_id',session.salonId).eq('user_id',customerId).eq('active',true).maybeSingle();
    if (membershipError) return fail(500, 'customer_lookup_failed', 'Could not verify the customer account.');
    if (membership && membership.role !== 'customer') return fail(409, 'customer_is_staff', 'That phone number belongs to a salon team member. Use a customer contact number.');
  } else {
    const guestId = randomUUID();
    const email = `walkin-${guestId}@guest.lilland.invalid`;
    const password = randomBytes(32).toString('hex');
    const { data: created, error: createError } = await db.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { full_name: input.customerName, account_type: 'walk_in_guest' }
    });
    if (createError || !created.user) {
      console.error('[walk-in] guest identity creation failed:', createError?.message);
      return fail(500, 'customer_create_failed', 'Could not create the walk-in customer record.');
    }
    customerId = created.user.id;
    createdGuest = true;
    const { error: profileUpsertError } = await db.from('profiles').upsert({
      id: customerId, full_name: input.customerName, phone: `+${phone.canonical}`, role: 'customer'
    });
    if (profileUpsertError) {
      await db.auth.admin.deleteUser(customerId);
      console.error('[walk-in] guest profile creation failed:', profileUpsertError.message);
      return fail(500, 'customer_create_failed', 'Could not save the walk-in customer details.');
    }
  }

  const { error: customerLinkError } = await db.from('salon_customers').upsert({
    salon_id: session.salonId, customer_id: customerId, active: true
  }, { onConflict: 'salon_id,customer_id' });
  if (customerLinkError) {
    if (createdGuest) await db.auth.admin.deleteUser(customerId);
    console.error('[walk-in] salon customer link failed:', customerLinkError.message);
    return fail(500, 'customer_create_failed', 'Could not register the customer with this salon.');
  }

  const { error: expiryError } = await db.rpc('expire_unpaid_appointment_holds', {
    p_actor: session.userId, p_salon: session.salonId, p_branch: input.branchId
  });
  if (expiryError) {
    if (createdGuest) await db.auth.admin.deleteUser(customerId);
    return fail(500, 'booking_failed', 'Could not validate temporary booking holds.');
  }

  const { data: appointmentId, error: bookingError } = await db.rpc('book_walk_in_appointment_for_salon_with_age', {
    p_actor: session.userId, p_salon: session.salonId, p_branch: input.branchId,
    p_customer: customerId, p_service: input.serviceId, p_staff: input.staffId,
    p_start: input.startsAt, p_notes: input.notes || null, p_key: idempotencyKey,
    p_recipient_age: input.recipientAge, p_recipient_name: input.recipientName
  });
  if (bookingError) {
    if (createdGuest) await db.auth.admin.deleteUser(customerId);
    const message = bookingError.message ?? '';
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This request key was already used for a different walk-in booking. Start a new booking attempt.');
    if (message.includes('slot_unavailable')) return fail(409, 'slot_unavailable', 'That stylist is not currently available for the selected time. Choose another time or stylist.');
    if (message.includes('stylist_off_shift')) return fail(409, 'stylist_off_shift', 'The selected stylist is not working at that time.');
    if (message.includes('stylist_unavailable')) return fail(409, 'stylist_unavailable', 'The selected stylist does not offer this service at this branch.');
    if (message.includes('service_unavailable')) return fail(404, 'service_unavailable', 'That service is not available at this branch.');
    if (message.includes('child_service_price_not_configured')) return fail(409, 'child_service_price_not_configured', 'The child price for this service is not configured. Ask an administrator to set it before booking.');
    if (message.includes('age_category_not_configured') || message.includes('age_category_ambiguous')) return fail(409, 'age_category_not_configured', 'The salon age categories need to be configured before this booking can be priced.');
    if (message.includes('invalid_recipient_details')) return fail(400, 'invalid_recipient_details', 'Enter the service recipient name and a valid age.');
    if (message.includes('walk_in_time_invalid')) return fail(400, 'walk_in_time_invalid', 'Walk-in appointments must start now or within the next two hours.');
    if (message.includes('forbidden')) return fail(403, 'forbidden', 'You cannot create walk-ins for this branch.');
    console.error('[walk-in] appointment creation failed:', message);
    return fail(500, 'booking_failed', 'Could not create the walk-in appointment.');
  }
  return ok({ appointmentId, customerId, customerCreated: createdGuest, paymentStatus: 'unpaid', depositRequired: true }, 201);
}
