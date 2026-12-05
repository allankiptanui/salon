import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PasswordForm } from '@/components/profile-forms';

// Reached from the emailed link (callback has already signed the person in).
export default async function ResetPassword() {
  const { data } = await (await createClient()).auth.getClaims();
  if (!data?.claims) redirect('/login');
  return (
    <main className="mx-auto min-h-screen max-w-md px-5 py-16">
      <h1 className="mb-6 text-3xl font-semibold">Choose a new password.</h1>
      <PasswordForm title="Set new password" />
    </main>
  );
}
