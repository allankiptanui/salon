import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

export async function GET() {
  if (process.env.NODE_ENV === 'production') return new NextResponse(null, { status: 404 });
  const { data, error } = await (await createClient()).auth.getClaims();
  const userId = (data?.claims?.sub as string | undefined) ?? null;
  let profile: unknown = null;
  let dbError: string | null = null;
  if (userId) {
    const r = await admin().from('profiles').select('role,suspended_at,deleted_at').eq('id', userId).maybeSingle();
    profile = r.data;
    dbError = r.error?.message ?? null;
  }
  return NextResponse.json({ claimsError: error?.message ?? null, hasUser: !!userId, profile, dbError });
}