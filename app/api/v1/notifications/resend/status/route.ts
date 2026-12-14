import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { verifyResendWebhookSignature } from '@/lib/notifications/resend-webhook';
import { readRequestBodyLimited } from '@/lib/notifications/read-limited-body';

export const runtime = 'nodejs';
const MAX_WEBHOOK_BYTES = 256 * 1024;

type ResendEvent = {
  type?: unknown;
  data?: {
    email_id?: unknown;
    to?: unknown;
    email?: unknown;
    bounce?: { type?: unknown } | null;
    bounce_type?: unknown;
  };
};

function recipientEmail(data: NonNullable<ResendEvent['data']>): string | null {
  const candidate = data.to ?? data.email;
  const value = Array.isArray(candidate) ? candidate[0] : candidate;
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export async function POST(req: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return fail(503, 'webhook_not_configured', 'Resend webhook verification is not configured.');

  const body = await readRequestBodyLimited(req, MAX_WEBHOOK_BYTES);
  if (!body.ok) {
    if (body.reason === 'too_large') return fail(413, 'payload_too_large', 'Webhook payload exceeds the allowed size.');
    return fail(400, 'invalid_payload', 'Webhook body must be valid UTF-8.');
  }
  const payload = body.body;
  const headers = {
    id: req.headers.get('svix-id'),
    timestamp: req.headers.get('svix-timestamp'),
    signature: req.headers.get('svix-signature')
  };
  if (!verifyResendWebhookSignature(payload, headers, secret)) {
    return fail(401, 'invalid_signature', 'Invalid or expired provider signature.');
  }

  let event: ResendEvent;
  try { event = JSON.parse(payload) as ResendEvent; }
  catch { return fail(400, 'invalid_payload', 'Invalid webhook payload.'); }

  const eventId = headers.id!;
  const eventType = typeof event.type === 'string' ? event.type : '';
  const data = event.data;
  if (!eventType || !data || typeof data !== 'object' ||
      typeof data.email_id !== 'string' || data.email_id.length < 1 || data.email_id.length > 200) {
    return fail(400, 'invalid_payload', 'Missing or invalid email event reference.');
  }

  const email = recipientEmail(data);
  const bounceType = String(data.bounce?.type ?? data.bounce_type ?? '').toLowerCase();
  const { data: processed, error } = await admin().rpc('process_resend_webhook_event', {
    p_event_id: eventId,
    p_event_type: eventType.slice(0, 100),
    p_email_id: data.email_id,
    p_email: email,
    p_bounce_type: bounceType || null
  });
  if (error) {
    console.error('[resend-webhook] atomic processing failed:', error.message);
    return fail(500, 'webhook_processing_failed', 'Could not process the delivery event.');
  }
  return ok({ received: true, duplicate: processed === false });
}
