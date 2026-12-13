import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';
import { verifyUnsubscribeToken } from '@/lib/marketing';

async function applyUnsubscribe(token: string) {
  const id = verifyUnsubscribeToken(token);
  if (!id) return new NextResponse('Invalid unsubscribe link.', { status: 400 });
  const db = admin();
  const { data: subscriber } = await db.from('marketing_subscribers').select('id,email').eq('id', id).maybeSingle();
  if (!subscriber) return new NextResponse('You are unsubscribed if this address was on our marketing list.', { status: 200 });
  const { error } = await db.from('marketing_subscribers').update({
    status: 'unsubscribed', confirmation_token_hash: null,
    confirmation_expires_at: null, updated_at: new Date().toISOString()
  }).eq('id', id);
  if (error) return new NextResponse('Could not process your request. Please try again.', { status: 500 });
  await db.from('marketing_consent_events').insert({ subscriber_id: id, email: subscriber.email, action: 'unsubscribed', source: 'email_link' });
  return new NextResponse('You have been unsubscribed from Lilland Salon marketing emails.', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// GET only displays a confirmation page so link-preview scanners cannot unsubscribe people.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (!verifyUnsubscribeToken(token)) return new NextResponse('Invalid unsubscribe link.', { status: 400 });
  const escaped = token.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  return new NextResponse(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · Lilland Salon</title><body style="font-family:system-ui;max-width:34rem;margin:4rem auto;padding:1rem"><h1>Unsubscribe from salon marketing emails</h1><p>Choose below to stop receiving promotional emails from Lilland Salon. Booking and account messages will continue.</p><form method="post" action="/api/marketing/unsubscribe"><input type="hidden" name="token" value="${escaped}"><button type="submit">Unsubscribe</button></form></body></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// RFC 8058 one-click endpoint. No login and no confirmation.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const token = form?.get('token')?.toString() ?? new URL(req.url).searchParams.get('token') ?? '';
  return applyUnsubscribe(token);
}
