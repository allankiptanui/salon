import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';

export default async function Page() {
  const s = await getSession();
  if (s) redirect(homeFor(s.role));
  return (
    <main className="mx-auto min-h-screen max-w-md px-5 py-16">
      <h1 className="text-3xl font-semibold">Create your account.</h1>
      <AuthForm mode="signup" />
    </main>
  );
}
