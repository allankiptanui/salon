import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PasswordForm } from '@/components/profile-forms';
import { AuthLayout } from '@/components/auth/auth-layout';

// Reached from the emailed link (callback has already signed the person in).
export default async function ResetPassword() {
  const { data } = await (await createClient()).auth.getClaims();
  if (!data?.claims) redirect('/login');
  return <AuthLayout title="Choose a new password."><PasswordForm title="Set new password" /></AuthLayout>;
}
