import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { safeNext } from '@/lib/salon/auth';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  const next = safeNext(url.searchParams.get('next'), '/provider/setup');

  if (!tokenHash || type !== 'email') {
    return NextResponse.redirect(new URL('/signup/professional?verification=invalid', url.origin));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: type as EmailOtpType
  });

  if (error || !data.user || !data.user.email_confirmed_at) {
    return NextResponse.redirect(new URL('/signup/professional?verification=expired', url.origin));
  }

  // Do not grant a role here. Verification proves email ownership only;
  // professional approval and capability grants remain separate workflows.
  return NextResponse.redirect(new URL(next, url.origin));
}
