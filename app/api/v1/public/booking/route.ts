import { randomBytes, createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, dbFail } from '@/lib/api';
import { getPublicSalonId, isPublicSalonSlug } from '@/lib/salon/public-booking';
import { rateLimit } from '@/lib/rate-limit';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  salonSlug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/).optional(),
  branchId: z.string().uuid(),
  serviceId: z.string().uuid(),
  staffId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true }),
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(24).optional().default(''),
  recipientAge: z.number().int().min(0).max(120),
  recipientName: z.string().trim().min(2).max(80),
  notes: z.string().trim().max(500).optional().default(''),
  acceptedPolicyVersionIds: z.array(z.string().uuid()).length(2),
  marketingConsent: z.boolean().default(false),
  marketingPolicyVersionId: z.string().uuid().nullable().optional()
});

export async function POST(req: Request) {
  const raw = await req.text().catch(() => '');
  if (raw.length > 16_384) return fail(413, 'request_too_large', 'The booking request is too large.');
  let parsedBody: unknown;
  try { parsedBody = JSON.parse(raw); } catch { return fail(400, 'invalid_booking', 'Check your contact details and appointment selections.'); }
  const parsed = bodySchema.safeParse(parsedBody);
  if (!parsed.success) return fail(400, 'invalid_booking', 'Check your contact details and appointment selections.');
  const input = parsed.data;
  if (input.salonSlug !== undefined && !isPublicSalonSlug(input.salonSlug)) return fail(400, 'invalid_salon', 'Choose a valid salon.');
  const ip = trustedClientIp(req.headers);
  if (!ip) return fail(503, 'request_identity_unavailable', 'Online booking is temporarily unavailable.');
  const ipHash = createHash('sha256').update(ip).digest('hex');
  const emailHash = createHash('sha256').update(input.email.toLowerCase()).digest('hex');
  if (!(await rateLimit('guest-booking:ip:' + ipHash, 8, 60 * 60_000))) return fail(429, 'rate_limited', 'Too many booking attempts from this connection. Try again later.');
  if (!(await rateLimit('guest-booking:email:' + emailHash, 4, 60 * 60_000))) return fail(429, 'rate_limited', 'Too many booking attempts for this email address. Try again later.');

  const key = req.headers.get('idempotency-key') ?? '';
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(key)) return fail(400, 'invalid_idempotency_key', 'Refresh the booking form and try again.');
  const salonId = await getPublicSalonId(input.salonSlug ?? null);
  if (!salonId) return fail(503, 'booking_unavailable', 'Online booking is temporarily unavailable.');

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data: bookingId, error } = await admin().rpc('book_guest_appointment_with_policy_consent_for_salon', {
    p_salon: salonId,
    p_branch: input.branchId,
    p_guest_name: input.fullName,
    p_guest_email: input.email.toLowerCase(),
    p_guest_phone: input.phone || null,
    p_service: input.serviceId,
    p_staff: input.staffId,
    p_start: input.startsAt,
    p_notes: input.notes || null,
    p_key: key,
    p_recipient_age: input.recipientAge,
    p_recipient_name: input.recipientName,
    p_token_hash: tokenHash,
    p_accepted_policy_ids: input.acceptedPolicyVersionIds,
    p_marketing_consent: input.marketingConsent,
    p_marketing_policy_id: input.marketingPolicyVersionId ?? null
  });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('slot_unavailable') || message.includes('stylist_unavailable')) return fail(409, 'slot_unavailable', 'That time is no longer available. Please select another time.');
    if (message.includes('age_category_not_configured') || message.includes('age_category_ambiguous') || message.includes('child_service_price_not_configured')) return fail(409, 'age_price_not_configured', 'The salon has not configured a valid price for this age and service. Please contact reception.');
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This booking request has already been used with different details. Refresh and start again.');
    if (message.includes('required_policy_unavailable')) return fail(503, 'policy_setup_required', 'Online booking is not yet available because the salon has not published its booking and cancellation terms.');
    if (message.includes('policy_acceptance_invalid')) return fail(409, 'policy_changed', 'The salon policies changed while you were booking. Review and accept the current versions, then try again.');
    if (message.includes('marketing_policy_unavailable')) return fail(409, 'marketing_policy_unavailable', 'The marketing notice changed. Please refresh the booking page and review the optional consent again.');
    if (message.includes('guest_booking_expired') || message.includes('guest_booking_not_pending')) return fail(410, 'guest_booking_expired', 'This booking hold has expired. Please select another time.');
    if (message.includes('service_unavailable') || message.includes('branch_unavailable') || message.includes('salon_unavailable')) return fail(404, 'service_unavailable', 'That service or branch is no longer available.');
    return dbFail(error);
  }

  const response = NextResponse.json({ data: { id: bookingId } }, { status: 201 });
  response.cookies.set('lilland_guest_claim', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 48 * 60 * 60
  });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
