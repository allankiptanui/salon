import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';

export const metadata: Metadata = { title: 'Create your account' };

export default async function Page() {
  const s = await getSession();
  if (s) redirect(homeFor(s.role));
  return <AuthLayout title="Create your account." subtitle="It takes a minute, and then booking is one tap."><AuthForm mode="signup" /></AuthLayout>;
}
