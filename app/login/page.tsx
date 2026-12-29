import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { isPlatformOwnerPath, safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; salon?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next, '/app');
  const session = await getSession();
  const guestClaim = (await cookies()).get('lilland_guest_claim')?.value;

  if (session && isPlatformOwnerPath(next)) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.aal === 'aal2') redirect(next);
  } else if (session && !guestClaim) {
    redirect(homeFor(session.role));
  }

  return <AuthLayout title="Welcome back." subtitle="Sign in to book and manage your appointments."><AuthForm mode="login" /></AuthLayout>;
}
