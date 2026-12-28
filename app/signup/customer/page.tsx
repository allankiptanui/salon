import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Create your Lilland account' };

export default async function CustomerSignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = params.next ? safeNext(params.next) : '/app';
  const session = await getSession();
  if (session) redirect(params.next ? next : homeFor(session.role));
  return (
    <AuthLayout title="Create your account." subtitle={params.next ? "Create your sign-in to continue setting up your independent professional account." : "Create your customer account to discover services and manage bookings."}>
      <AuthForm mode="signup" />
    </AuthLayout>
  );
}
