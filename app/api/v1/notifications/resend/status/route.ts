import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { verifyResendWebhookSignature } from '@/lib/notifications/resend-webhook';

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

  const payload = await req.text();
  if (Buffer.byteLength(payload, 'utf8') > MAX_WEBHOOK_BYTES) {
    return fail(413, 'payload_too_large', 'Webhook payload exceeds the allowed size.');
  }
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

  const emailId = data.email_id;
  const email = recipientEmail(data);
  const bounceType = String(data.bounce?.type ?? data.bounce_type ?? '').toLowerCase();
  const db = admin();

  // A committed event ledger row means the entire prior processing transaction completed.
  const { data: seen, error: seenError } = await db.from('resend_webhook_events')
    .select('event_id').eq('event_id', eventId).maybeSingle();
  if (seenError) return fail(500, 'webhook_ledger_unavailable', 'Could not check webhook idempotency.');
  if (seen) return ok({ received: true, duplicate: true });

  const now = new Date().toISOString();
  if (eventType === 'email.delivery_delayed') {
    const [{ error }, { error: guestError }] = await Promise.all([
      db.from('notification_delivery_jobs').update({ last_error: 'provider_delivery_delayed', updated_at: now })
        .eq('provider_reference', emailId).eq('channel', 'email').eq('status', 'sent'),
      db.from('guest_notification_delivery_jobs').update({ last_error: 'provider_delivery_delayed', updated_at: now })
        .eq('provider_reference', emailId).eq('channel', 'email').eq('status', 'sent')
    ]);
    if (error || guestError) return fail(500, 'webhook_update_failed', 'Could not record the provider delay.');
  } else if (eventType === 'email.delivered') {
    const patch = { status: 'delivered', delivered_at: now, last_error: null, locked_at: null, updated_at: now };
    const [{ error }, { error: guestError }] = await Promise.all([
      db.from('notification_delivery_jobs').update(patch)
        .eq('provider_reference', emailId).eq('channel', 'email').in('status', ['sent', 'failed']),
      db.from('guest_notification_delivery_jobs').update(patch)
        .eq('provider_reference', emailId).eq('channel', 'email').in('status', ['sent', 'failed'])
    ]);
    if (error || guestError) return fail(500, 'webhook_update_failed', 'Could not record email delivery.');
  } else if (['email.bounced', 'email.complained', 'email.failed'].includes(eventType)) {
    const [{ data: jobs, error }, { error: guestError }] = await Promise.all([
      db.from('notification_delivery_jobs').update({
        status: 'failed', last_error: eventType, locked_at: null, updated_at: now
      }).eq('provider_reference', emailId).eq('channel', 'email')
        .in('status', ['sent', 'queued', 'processing']).select('salon_id,user_id'),
      db.from('guest_notification_delivery_jobs').update({
        status: 'failed', last_error: eventType, locked_at: null, updated_at: now
      }).eq('provider_reference', emailId).eq('channel', 'email')
        .in('status', ['sent', 'queued', 'processing'])
    ]);
    if (error || guestError) return fail(500, 'webhook_update_failed', 'Could not record email failure.');

    // Permanent bounce and complaint suppress future transactional and marketing mail.
    // A temporary bounce or generic provider failure only fails this delivery attempt.
    const permanent = eventType === 'email.complained' ||
      (eventType === 'email.bounced' && ['permanent', 'hard'].includes(bounceType));
    if (permanent && email) {
      const { error: suppressionError } = await db.from('email_suppressions').upsert({
        email,
        reason: eventType === 'email.complained' ? 'complaint' : 'hard_bounce',
        source_event_id: eventId,
        details: { event_type: eventType, bounce_type: bounceType, email_id: emailId }
      }, { onConflict: 'email' });
      if (suppressionError) return fail(500, 'suppression_failed', 'Could not update the email suppression list.');

      const { error: marketingError } = await db.from('marketing_subscribers')
        .update({ status: 'unsubscribed', confirmation_token_hash: null, confirmation_expires_at: null, updated_at: now })
        .eq('email', email);
      // Marketing tables are present on this branch, but transactional delivery must
      // still be protected by the global suppression row even if that optional update fails.
      if (marketingError) console.error('[resend-webhook] marketing status update failed:', marketingError.message);
    }

    // Opt-out on a particular profile only for that profile's matching address;
    // global suppression above remains authoritative for every recipient.
    for (const job of (jobs ?? []) as { salon_id: string; user_id: string }[]) {
      const { error: preferenceError } = await db.from('notification_channel_preferences').update({
        transactional_opt_in: false, marketing_opt_in: false, opted_out_at: now, updated_at: now
      }).eq('salon_id', job.salon_id).eq('user_id', job.user_id).eq('channel', 'email');
      if (preferenceError) return fail(500, 'preference_update_failed', 'Email failed, but the affected profile preference could not be suppressed.');
    }
  }

  // Unknown event types are safely recorded and acknowledged; provider retries cannot
  // turn an intentionally ignored event into repeated processing.
  const { error: inserted } = await db.from('resend_webhook_events').insert({
    event_id: eventId,
    event_type: eventType.slice(0, 100),
    email_id: emailId,
    received_at: now
  });
  if (inserted?.code === '23505') return ok({ received: true, duplicate: true });
  if (inserted) {
    console.error('[resend-webhook] ledger insert failed:', inserted.message);
    return fail(500, 'webhook_ledger_write_failed', 'Could not record webhook processing.');
  }

  return ok({ received: true, event: eventType, email: email ? createHash('sha256').update(email).digest('hex').slice(0, 12) : null });
}
