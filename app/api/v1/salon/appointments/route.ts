import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { bookBody, pageQuery } from '@/lib/salon-schemas';
import { appointmentReadBranchScope } from '@/lib/permissions';
import { getSession } from '@/lib/session';

// Book. Send an "Idempotency-Key" header (any unique string per click) so retries never double-book.
export async function POST(req: Request) {
  const g = await guard('appointment:book', { limit: 10 });
  if ('res' in g) return g.res;
  const payload = await req.json().catch(() => null);
  const body = bookBody.safeParse(payload);
  if (!body.success) return fail(400, 'invalid', 'Invalid booking details.');
  const consent = z.object({
    acceptedPolicyVersionIds: z.array(z.string().uuid()).length(2),
    marketingConsent: z.boolean().default(false),
    marketingPolicyVersionId: z.string().uuid().nullable().optional()
  }).safeParse(payload);
  if (!consent.success) return fail(400, 'policy_consent_required', 'Review and accept the current booking and cancellation policies.');
  const key = req.headers.get('idempotency-key')?.slice(0, 100) ?? null;

  const db = admin();
  let recipientAge = body.data.recipientAge;
  let recipientName = body.data.recipientName;
  if (body.data.familyMemberId) {
    if (g.s.role !== 'customer') return fail(403, 'forbidden', 'Only the signed-in customer can book using their saved family profiles.');
    const { data: familyMember, error: familyError } = await db.from('customer_family_members')
      .select('id,display_name,date_of_birth')
      .eq('id', body.data.familyMemberId)
      .eq('salon_id', g.s.salonId)
      .eq('guardian_user_id', g.s.userId)
      .eq('active', true)
      .maybeSingle();
    if (familyError) return dbFail(familyError);
    if (!familyMember) return fail(404, 'family_member_not_found', 'That family profile is unavailable. Refresh your family profiles and try again.');
    recipientName = familyMember.display_name;
    if (familyMember.date_of_birth) {
      const birth = new Date(`${familyMember.date_of_birth}T00:00:00.000Z`);
      const appointment = new Date(`${body.data.startsAt.slice(0, 10)}T00:00:00.000Z`);
      if (Number.isNaN(birth.getTime()) || birth > appointment) return fail(400, 'invalid_family_date_of_birth', 'The family profile date of birth is invalid for this appointment date.');
      recipientAge = appointment.getUTCFullYear() - birth.getUTCFullYear();
      const birthdayPending = appointment.getUTCMonth() < birth.getUTCMonth()
        || (appointment.getUTCMonth() === birth.getUTCMonth() && appointment.getUTCDate() < birth.getUTCDate());
      if (birthdayPending) recipientAge -= 1;
      if (recipientAge < 0 || recipientAge > 120) return fail(400, 'invalid_family_age', 'The calculated age is outside the supported range. Update the family profile date of birth.');
    }
    if (recipientAge >= 18) return fail(409, 'family_member_adult_transition', 'This family member has reached adulthood. They must book using their own verified customer account; saved dependant profiles are for minors.');
  }
  const { data: branch, error: branchError } = await db.from('salon_branches').select('id').eq('id', body.data.branchId).eq('salon_id', g.s.salonId).eq('active', true).maybeSingle();
  if (branchError) return dbFail(branchError);
  if (!branch) return fail(404, 'branch_not_found', 'That branch is unavailable.');
  const { data: service, error: serviceError } = await db.from('salon_services').select('id').eq('id', body.data.serviceId).eq('salon_id', g.s.salonId).or(`branch_id.is.null,branch_id.eq.${body.data.branchId}`).eq('active', true).is('deleted_at', null).maybeSingle();
  if (serviceError) return dbFail(serviceError);
  if (!service) return fail(404, 'service_not_available', 'That service is not offered at the selected branch.');
  const { error: expiryError } = await db.rpc('expire_unpaid_appointment_holds', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_branch: body.data.branchId
  });
  if (expiryError) return dbFail(expiryError);
  const { data, error } = await db.rpc('book_appointment_with_policy_consent_for_salon', {
    p_salon: g.s.salonId, p_branch: body.data.branchId, p_customer: g.s.userId,
    p_service: body.data.serviceId, p_staff: body.data.staffId,
    p_start: body.data.startsAt, p_notes: body.data.notes ?? null, p_key: key,
    p_recipient_age: recipientAge, p_recipient_name: recipientName,
    p_accepted_policy_ids: consent.data.acceptedPolicyVersionIds,
    p_marketing_consent: consent.data.marketingConsent,
    p_marketing_policy_id: consent.data.marketingPolicyVersionId ?? null
  });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('required_policy_unavailable')) return fail(503, 'policy_setup_required', 'Booking is unavailable because the salon has not published its booking and cancellation terms.');
    if (message.includes('policy_acceptance_invalid')) return fail(409, 'policy_changed', 'The salon policies changed while you were booking. Review and accept the current versions again.');
    if (message.includes('marketing_policy_unavailable')) return fail(409, 'marketing_policy_unavailable', 'The marketing notice changed. Refresh and review the optional consent again.');
    if (message.includes('age_category_not_configured') || message.includes('age_category_ambiguous') || message.includes('child_service_price_not_configured')) return fail(409, 'age_price_not_configured', 'The salon has not configured a valid price for this age and service. Please ask reception for assistance.');
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This booking request key was already used with different recipient details. Start a new booking.');
    if (message.includes('slot_held')) return fail(409, 'slot_held', 'This time is temporarily held for another customer. Please choose another slot.');
    return dbFail(error);
  }
  return ok({ id: data }, 201);
}

// List. Customers see their own; staff see assigned bookings; managers/admins
// see only branches resolved by the server-side session.
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  const q = pageQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const from = (q.page - 1) * q.pageSize;

  let query = admin().from('appointments')
    .select('id,starts_at,ends_at,status,price,payment_status,notes,customer_id,staff_id,salon_services!appointments_service_id_fkey(name)', { count: 'exact' })
    .eq('salon_id', s.salonId).order('starts_at', { ascending: false }).range(from, from + q.pageSize - 1);
  const branchScope = appointmentReadBranchScope(s.role, s.branchIds);
  if (branchScope !== null) {
    // Admin sessions resolve all active salon branches; manager sessions resolve assigned branches only.
    query = query.in('branch_id', branchScope);
  } else if (s.role === 'staff') {
    query = query.eq('staff_id', s.userId).eq('branch_id', s.branchId);
  } else {
    query = query.eq('customer_id', s.userId);
  }
  const { data, count, error } = await query;
  if (error) return dbFail(error);
  return Response.json({ data, page: q.page, pageSize: q.pageSize, total: count ?? 0 });
}
