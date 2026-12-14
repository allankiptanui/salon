import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const s = await getSession();
  const guestClaim = (await cookies()).get('lilland_guest_claim')?.value;
  if (s && !guestClaim) redirect(params.next ? safeNext(params.next) : homeFor(s.role));
  return <AuthLayout title="Welcome back." subtitle="Sign in to book and manage your appointments."><AuthForm mode="login" /></AuthLayout>;
}
