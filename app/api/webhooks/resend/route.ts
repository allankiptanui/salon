import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';
import { normalizeEmail } from '@/lib/marketing';

function verifySvix(raw: string, headers: Headers): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const id = headers.get('svix-id');
  const timestamp = headers.get('svix-timestamp');
  const signature = headers.get('svix-signature');
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 5 * 60) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${raw}`).digest();
  return signature.split(' ').some((part) => {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) return false;
    const supplied = Buffer.from(value, 'base64');
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySvix(raw, req.headers)) return new NextResponse('Invalid signature', { status: 401 });
  let event: { type?: string; data?: Record<string, any> };
  try { event = JSON.parse(raw); } catch { return new NextResponse('Invalid JSON', { status: 400 }); }

  const eventId = req.headers.get('svix-id')!;
  const type = String(event.type ?? '');
  const data = event.data ?? {};
  const recipient = data.to ?? data.email;
  const emails = Array.isArray(recipient) ? recipient : (typeof recipient === 'string' ? [recipient] : []);
  const email = emails.length ? normalizeEmail(String(emails[0])) : null;
  const bounceType = String(data.bounce?.type ?? data.bounce_type ?? '').toLowerCase();
  const storedType = type === 'email.bounced' && email && (bounceType === 'temporary' || bounceType === 'soft')
    ? 'email.bounced.soft' : type;

  const db = admin();
  const { data: seen } = await db.from('resend_webhook_events').select('event_id').eq('event_id', eventId).maybeSingle();
  if (seen) return NextResponse.json({ received: true, duplicate: true });

  if (type === 'email.bounced' && email) {
    if (bounceType === 'permanent' || bounceType === 'hard') {
      const { error } = await db.from('email_suppressions').upsert({
        email, reason: 'hard_bounce', source_event_id: eventId, details: { type, bounceType }
      }, { onConflict: 'email' });
      if (error) return new NextResponse('Could not update suppression', { status: 500 });
      await db.from('marketing_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('email', email);
    } else if (bounceType === 'temporary' || bounceType === 'soft') {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString();
      const { count, error } = await db.from('resend_webhook_events')
        .select('event_id', { count: 'exact', head: true })
        .eq('email', email).eq('event_type', 'email.bounced.soft').gte('created_at', since);
      if (error) return new NextResponse('Could not count soft bounces', { status: 500 });
      if ((count ?? 0) >= 2) {
        const { error: suppressionError } = await db.from('email_suppressions').upsert({
          email, reason: 'soft_bounce_limit', source_event_id: eventId,
          details: { type, bounceType, count, windowDays: 30 }
        }, { onConflict: 'email' });
        if (suppressionError) return new NextResponse('Could not update suppression', { status: 500 });
        await db.from('marketing_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('email', email);
      }
    }
  }

  if (type === 'email.complained' && email) {
    const { error } = await db.from('email_suppressions').upsert({
      email, reason: 'complaint', source_event_id: eventId, details: { type }
    }, { onConflict: 'email' });
    if (error) return new NextResponse('Could not update suppression', { status: 500 });
    await db.from('marketing_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('email', email);
    await db.from('marketing_consent_events').insert({ email, action: 'suppressed', source: 'resend_complaint' });
  }
  const { error: inserted } = await db.from('resend_webhook_events')
    .insert({ event_id: eventId, event_type: storedType, email });
  if (inserted?.code === '23505') return NextResponse.json({ received: true, duplicate: true });
  if (inserted) return new NextResponse('Could not record event', { status: 500 });
  return NextResponse.json({ received: true });
}
