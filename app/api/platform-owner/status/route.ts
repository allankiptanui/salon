import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isPlatformOwner } from '@/lib/platform-owner';

export const dynamic = 'force-dynamic';

// Tells a signed-in caller only about their own account, so sign in knows to ask for the second factor.
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const owner = typeof userId === 'string' && (await isPlatformOwner(userId));
  return NextResponse.json({ owner }, { headers: { 'Cache-Control': 'private, no-store' } });
}
