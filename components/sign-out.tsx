'use client';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

export function SignOut({ redirectTo = '/' }: { redirectTo?: string }) {
  const router = useRouter();
  return (
    <button className="btn-ghost !min-h-9 !px-4"
      onClick={async () => { await createClient().auth.signOut(); router.replace(redirectTo.startsWith('/') && !redirectTo.startsWith('//') ? redirectTo : '/'); router.refresh(); }}>
      Sign out
    </button>
  );
}
