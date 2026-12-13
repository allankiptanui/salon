import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';
import { hashToken } from '@/lib/marketing';

async function confirm(token: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return new NextResponse('This confirmation link is invalid or has expired.', { status: 400 });
  const db = admin();
  const { data: subscriber } = await db.from('marketing_subscribers')
    .select('id,email,status,confirmation_expires_at')
    .eq('confirmation_token_hash', hashToken(token)).maybeSingle();
  if (!subscriber || subscriber.status !== 'pending' || !subscriber.confirmation_expires_at ||
      new Date(subscriber.confirmation_expires_at).getTime() < Date.now()) {
    return new NextResponse('This confirmation link is invalid or has expired. Please subscribe again.', { status: 400 });
  }
  const { data: suppression } = await db.from('email_suppressions').select('email').eq('email', subscriber.email).maybeSingle();
  if (suppression) return new NextResponse('This address cannot be subscribed because it is suppressed.', { status: 409 });

  const now = new Date().toISOString();
  const { error } = await db.from('marketing_subscribers').update({
    status: 'subscribed', consent_at: now, confirmation_token_hash: null,
    confirmation_expires_at: null, updated_at: now
  }).eq('id', subscriber.id).eq('status', 'pending');
  if (error) return new NextResponse('Could not confirm your subscription. Please try again.', { status: 500 });
  await db.from('marketing_consent_events').insert({ subscriber_id: subscriber.id, email: subscriber.email, action: 'confirmed', source: 'double_opt_in' });
  return new NextResponse('Your Lilland Salon email subscription is confirmed. Thank you!', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// GET displays a confirmation page. The subscription is activated only after an explicit POST.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return new NextResponse('Invalid confirmation link.', { status: 400 });
  const escaped = token.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  return new NextResponse(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirm subscription · Lilland Salon</title><body style="font-family:system-ui;max-width:34rem;margin:4rem auto;padding:1rem"><h1>Confirm your subscription</h1><p>Confirm that you want to receive occasional Lilland Salon news and promotional offers by email.</p><form method="post" action="/api/marketing/confirm"><input type="hidden" name="token" value="${escaped}"><button type="submit">Confirm subscription</button></form></body></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  return confirm(form?.get('token')?.toString() ?? '');
}
