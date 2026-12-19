import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/auth/auth-layout';
import { ProfessionalSignupForm } from '@/components/professional-signup-form';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Register as an independent professional' };

export default async function ProfessionalSignupPage({
  searchParams
}: {
  searchParams: Promise<{ delivery?: string }>;
}) {
  const params = await searchParams;
  const delivery = params.delivery === 'studio' || params.delivery === 'mobile' ? params.delivery : null;
  const session = await getSession();
  if (session) redirect(homeFor(session.role));

  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (user && user.email_confirmed_at) redirect('/provider/setup');

  if (user) {
    return (
      <AuthLayout title="Email verification pending." subtitle="Your professional account exists, but your email address has not been verified.">
        <section className="card space-y-3">
          <p className="text-sm leading-6 text-muted">Lilland has not enabled its verification email sender yet. Your account remains unverified, and professional setup is not available until a real verification process is configured and completed.</p>
          <p className="text-sm text-muted">Your mobile number remains unverified and is not required for onboarding after email verification.</p>
        </section>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Join Lilland as a professional."
      subtitle="Create your independent professional identity. Salon employee accounts continue to be managed by the salon."
    >
      <ProfessionalSignupForm delivery={delivery} />
    </AuthLayout>
  );
}
