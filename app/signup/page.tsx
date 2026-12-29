import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Create your account' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; salon?: string }> }) {
  const params = await searchParams;
  const session = await getSession();
  const guestClaim = (await cookies()).get('lilland_guest_claim')?.value;
  if (session && !guestClaim) redirect(params.next ? safeNext(params.next) : homeFor(session.role));
  return <AuthLayout title="Create your account." subtitle="Verify your email to finish setup and claim your saved appointment."><AuthForm mode="signup" /></AuthLayout>;
}
