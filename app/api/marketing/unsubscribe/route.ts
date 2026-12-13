import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';
import { verifyUnsubscribeToken } from '@/lib/marketing';

async function unsubscribe(token: string) {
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

// Standard browser unsubscribe link.
export async function GET(req: Request) {
  return unsubscribe(new URL(req.url).searchParams.get('token') ?? '');
}

// RFC 8058 one-click List-Unsubscribe endpoint (no login, no confirmation).
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const token = form?.get('token')?.toString() ?? new URL(req.url).searchParams.get('token') ?? '';
  const result = await unsubscribe(token);
  if (!result.ok) return result;
  return new NextResponse(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
