'use client';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

export function SignOut() {
  const router = useRouter();
  return (
    <button className="btn-ghost !min-h-9 !px-4"
      onClick={async () => { await createClient().auth.signOut(); router.replace('/'); router.refresh(); }}>
      Sign out
    </button>
  );
}
