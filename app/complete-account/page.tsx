import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AuthLayout } from '@/components/auth/auth-layout';
import { CompleteAccountForm } from '@/components/complete-account-form';

export const dynamic = 'force-dynamic';

export default async function CompleteAccountPage({ searchParams }: { searchParams: Promise<{ guestBooking?: string }> }) {
  const { data } = await (await createClient()).auth.getClaims();
  if (!data?.claims) redirect('/login?next=%2Fcomplete-account');
  const params = await searchParams;
  return <AuthLayout title="Finish your customer account." subtitle="One final step to secure your Lilland Salon account.">
    <CompleteAccountForm guestBooking={params.guestBooking === '1'} />
  </AuthLayout>;
}
