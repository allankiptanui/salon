'use client';
import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';

export default function ForgotPassword() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true);
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/reset-password` });
    setBusy(false); setSent(true); // same message whether or not the email exists (no account enumeration)
  }

  return (
    <main className="mx-auto min-h-screen max-w-md px-5 py-16">
      <h1 className="text-3xl font-semibold">Reset your password.</h1>
      {sent ? (
        <p role="status" className="mt-6 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">If that email has an account, a reset link is on its way.</p>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" required className="field" autoComplete="email" /></div>
          <button className="btn w-full" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link href="/login" className="text-brand underline">Back to sign in</Link></p>
    </main>
  );
}
