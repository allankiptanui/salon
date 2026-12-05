import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';

export const metadata: Metadata = { title: 'Sign in' };

export default async function Page() {
  const s = await getSession();
  if (s) redirect(homeFor(s.role));
  return <AuthLayout title="Welcome back." subtitle="Sign in to book and manage your appointments."><AuthForm mode="login" /></AuthLayout>;
}
