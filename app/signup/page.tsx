import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Create your account' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const s = await getSession();
  if (s) redirect(params.next ? safeNext(params.next) : homeFor(s.role));
  return <AuthLayout title="Create your account." subtitle="It takes a minute, and then booking is one tap."><AuthForm mode="signup" /></AuthLayout>;
}
