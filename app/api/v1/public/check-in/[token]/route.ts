import { createHash } from 'node:crypto';
import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';

const schema = z.object({
  customerName: z.string().trim().min(2).max(80),
  recipientName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(9).max(24),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  notificationChannel: z.enum(['sms','whatsapp','email','none']),
  transactionalConsent: z.boolean(),
  serviceId: z.string().uuid(),
  recipientAge: z.number().int().min(0).max(120)
});

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function normalizeKenyanPhone(raw: string) {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 10) return `+254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) return `+254${digits}`;
  return null;
}

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return fail(404, 'qr_not_found', 'This salon check-in code is invalid or has expired.');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!(await rateLimit(`public-checkin-ip:${sha256(ip)}`, 12, 60_000))) {
    return fail(429, 'rate_limited', 'Too many check-in attempts. Please wait a moment and try again.');
  }

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid_checkin', 'Enter your name, a valid Kenyan phone number, service and recipient age.');
  const phone = normalizeKenyanPhone(body.data.phone);
  if (!phone) return fail(400, 'invalid_phone', 'Enter a valid Kenyan mobile number, for example 0712345678 or +254712345678.');
  if (body.data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.data.email)) {
    return fail(400, 'invalid_email', 'Enter a valid email address or leave it blank.');
  }
  if (!(await rateLimit(`public-checkin-phone:${sha256(phone)}`, 3, 60_000))) {
    return fail(429, 'phone_rate_limited', 'This phone number has reached the check-in limit. Please ask reception for help.');
  }

  const idempotencyKey = req.headers.get('idempotency-key')?.trim() ?? '';
  const accessToken = body.data && req.headers.get('x-queue-access-token')?.trim() || '';
  if (idempotencyKey.length < 8 || idempotencyKey.length > 100 || !/^[a-f0-9]{64}$/i.test(accessToken)) {
    return fail(400, 'invalid_request_token', 'Refresh the page and try checking in again.');
  }

  const db = admin();
  const { data, error } = await db.rpc('create_public_walkin_checkin', {
    p_qr_token_hash: sha256(token),
    p_customer_name: body.data.customerName,
    p_recipient_name: body.data.recipientName,
    p_phone_e164: phone,
    p_email: body.data.email || null,
    p_notification_channel: body.data.notificationChannel,
    p_transactional_contact_consent: body.data.transactionalConsent,
    p_service_id: body.data.serviceId,
    p_recipient_age: body.data.recipientAge,
    p_access_token_hash: sha256(accessToken),
    p_idempotency_key: idempotencyKey,
    p_request_fingerprint: sha256(JSON.stringify({ qr: sha256(token), name: body.data.customerName.trim(), recipientName: body.data.recipientName.trim(), phone, email: body.data.email?.trim().toLowerCase() || null, notificationChannel: body.data.notificationChannel, transactionalConsent: body.data.transactionalConsent, serviceId: body.data.serviceId, recipientAge: body.data.recipientAge }))
  });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('invalid_or_revoked_qr')) return fail(404, 'qr_not_found', 'This salon check-in code is invalid or has expired.');
    if (message.includes('service_unavailable')) return fail(400, 'service_unavailable', 'That service is not available at this branch.');
    if (message.includes('age_category_not_configured') || message.includes('age_category_ambiguous')) return fail(409, 'age_pricing_not_configured', 'The salon has not configured a valid age category for this age. Please ask reception for assistance.');
    if (message.includes('child_service_price_not_configured')) return fail(409, 'child_price_not_configured', 'A child price has not been configured for this service. Please ask reception for assistance.');
    if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This check-in request key was already used with different details. Refresh the page to start a new check-in.');
    if (message.includes('invalid_checkin_details')) return fail(400, 'invalid_checkin', 'Check your name, phone number and age.');
    return dbFail(error);
  }
  return ok({ ...data, accessToken }, 201);
}
