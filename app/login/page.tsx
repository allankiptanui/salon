import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; delivery?: string }> }) {
  const params = await searchParams;
  const delivery = params.delivery === 'studio' || params.delivery === 'mobile' ? params.delivery : null;
  const defaultNext = delivery ? `/provider/setup?delivery=${delivery}` : '/app';
  const next = safeNext(params.next, defaultNext);
  const s = await getSession();
  if (s) redirect(params.next || delivery ? next : homeFor(s.role));
  return <AuthLayout title="Welcome back." subtitle="Sign in to book and manage your appointments."><AuthForm mode="login" /></AuthLayout>;
}
