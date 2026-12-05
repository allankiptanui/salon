'use client';
import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';
import { AuthLayout } from '@/components/auth/auth-layout';

export default function ForgotPassword() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return setErr('Enter a valid email address, like name@example.com.');
    setErr(''); setBusy(true);
    await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/reset-password` });
    setBusy(false); setSent(true); // same message whether or not the email exists (no account enumeration)
  }

  return (
    <AuthLayout title="Reset your password." subtitle="Enter your email and we will send you a link.">
      {sent ? (
        <p role="status" className="rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">If that email has an account, a reset link is on its way.</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <div><label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required className="field" autoComplete="email" aria-invalid={err ? true : undefined} aria-describedby={err ? 'email-err' : undefined} />
            {err && <p id="email-err" role="alert" className="error-text">{err}</p>}</div>
          <button className="btn w-full" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="mt-8 text-center text-sm"><Link href="/login" className="text-brand underline underline-offset-4">Back to sign in</Link></p>
    </AuthLayout>
  );
}
