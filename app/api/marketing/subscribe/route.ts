import { z } from 'zod';
import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';
import { rateLimit } from '@/lib/rate-limit';
import { appUrl, createConfirmationToken, hashToken, normalizeEmail } from '@/lib/marketing';
import { sendSalonEmail, escapeEmailHtml } from '@/lib/email';

const bodySchema = z.object({ email: z.string().trim().email().max(254), source: z.string().trim().max(80).optional() });

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!rateLimit(`marketing-subscribe:${ip}`, 5, 60 * 60_000)) {
    return NextResponse.json({ message: 'Please wait before trying again.' }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: 'Enter a valid email address.' }, { status: 400 });

  const email = normalizeEmail(parsed.data.email);
  if (!rateLimit(`marketing-subscribe-email:${email}`, 3, 60 * 60_000)) {
    return NextResponse.json({ message: 'Please wait before trying again.' }, { status: 429 });
  }
  const db = admin();
  const { data: existingSuppression } = await db.from('email_suppressions').select('email').eq('email', email).maybeSingle();
  if (existingSuppression) return NextResponse.json({ message: 'If this address can be subscribed, a confirmation email will arrive shortly.' });

  const { data: existing } = await db.from('marketing_subscribers').select('id,status,confirmation_expires_at').eq('email', email).maybeSingle();
  if (existing?.status === 'pending' && existing.confirmation_expires_at && new Date(existing.confirmation_expires_at).getTime() > Date.now() - 60_000) {
    return NextResponse.json({ message: 'If this address can be subscribed, a confirmation email will arrive shortly.' });
  }
  if (existing?.status === 'subscribed') return NextResponse.json({ message: 'If this address can be subscribed, a confirmation email will arrive shortly.' });

  const token = createConfirmationToken();
  const expires = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
  const source = parsed.data.source ?? 'website_signup';
  const { data: subscriber, error } = await db.from('marketing_subscribers').upsert({
    email, status: 'pending', consent_at: null, consent_source: source,
    confirmation_token_hash: hashToken(token), confirmation_expires_at: expires, updated_at: new Date().toISOString()
  }, { onConflict: 'email' }).select('id').single();
  if (error || !subscriber) return NextResponse.json({ message: 'Could not process your subscription. Please try again.' }, { status: 500 });

  await db.from('marketing_consent_events').insert({ subscriber_id: subscriber.id, email, action: 'requested', source });
  const link = appUrl(`/api/marketing/confirm?token=${encodeURIComponent(token)}`);
  await sendSalonEmail({
    to: email,
    subject: 'Confirm your Lilland Salon updates',
    text: `Please confirm that you want to receive occasional news and promotional offers from Lilland Salon. Confirm here: ${link}. This link expires in 24 hours. If you did not request this, ignore this email.`,
    html: `<p>Please confirm that you want to receive occasional news and promotional offers from Lilland Salon.</p><p><a href="${link}">Confirm subscription</a></p><p>This link expires in 24 hours. If you did not request this, ignore this email.</p>`
  });
  return NextResponse.json({ message: 'If this address can be subscribed, a confirmation email will arrive shortly.' });
}
