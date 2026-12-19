import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/auth/auth-layout';
import { ProfessionalSignupForm } from '@/components/professional-signup-form';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';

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

  return (
    <AuthLayout
      title="Join Lilland as a professional."
      subtitle="Create your independent professional identity. Salon employee accounts continue to be managed by the salon."
    >
      <ProfessionalSignupForm delivery={delivery} />
    </AuthLayout>
  );
}
