import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/auth/auth-layout';
import { ProfessionalSignupForm } from '@/components/professional-signup-form';
import { ProfessionalVerificationResend } from '@/components/professional-verification-resend';
import { getSession } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Register as an independent professional' };

export default async function ProfessionalSignupPage({
  searchParams
}: {
  searchParams: Promise<{ delivery?: string; next?: string; verification?: string }>;
}) {
  const params = await searchParams;
  const delivery = params.delivery === 'studio' || params.delivery === 'mobile' ? params.delivery : null;
  const defaultNext = `/provider/setup${delivery ? `?delivery=${delivery}` : ''}`;
  const next = safeNext(params.next, defaultNext);
  const session = await getSession();
  if (session) redirect(next);

  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (user && user.email_confirmed_at) redirect(next);

  if (user) {
    return (
      <AuthLayout title="Email verification pending." subtitle="Your professional account exists, but your email address has not been verified.">
        <section className="card space-y-3">
          <p className="text-sm leading-6 text-muted">Your account is awaiting email confirmation. Check your inbox and spam folder, then open the verification link. Professional setup remains unavailable until the address is confirmed.</p>
          <p className="text-sm text-muted">Email verification confirms address ownership only; it does not approve your professional application or grant additional permissions.</p>
          <ProfessionalVerificationResend email={user.email ?? ''} next={next} />
        </section>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Join Lilland as a professional."
      subtitle="Create your independent professional identity. Salon employee accounts continue to be managed by the salon."
    >
      {params.verification === 'expired' && <p role="alert" className="mb-4 rounded-xl bg-warning/10 px-3 py-2 text-sm">That verification link is invalid, expired, or has already been used. Request a fresh email below or register again if you have not completed registration.</p>}
      {params.verification === 'invalid' && <p role="alert" className="mb-4 rounded-xl bg-warning/10 px-3 py-2 text-sm">The verification link is incomplete. Request a fresh verification email.</p>}
      <ProfessionalSignupForm delivery={delivery} next={next} />
      <section className="card mt-5 space-y-2">
        <h2 className="text-base font-semibold">Already registered?</h2>
        <p className="text-sm text-muted">If you created a professional account but did not receive its email, request another verification message.</p>
        <ProfessionalVerificationResend email="" next={next} />
      </section>
    </AuthLayout>
  );
}
