'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

export function AuthForm({ mode }: { mode: 'signup' | 'login' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(''); setNotice(''); setBusy(true);
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email') ?? '').trim();
    const password = String(f.get('password') ?? '');
    const supabase = createClient();

    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: {
          data: { full_name: String(f.get('full_name') ?? '').trim(), phone: String(f.get('phone') ?? '').trim() },
          emailRedirectTo: `${location.origin}/auth/callback`
        }
      });
      setBusy(false);
      if (error) return setError(error.message);
      if (!data.session) return setNotice('Check your email and click the confirmation link to finish.');
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setError('Wrong email or password.');
    }
    router.replace('/app');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      {mode === 'signup' && (
        <>
          <div><label className="label" htmlFor="full_name">Full name</label>
            <input id="full_name" name="full_name" required maxLength={80} autoComplete="name" className="field" /></div>
          <div><label className="label" htmlFor="phone">Phone</label>
            <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="0712 345 678" className="field" /></div>
        </>
      )}
      <div><label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="field" /></div>
      <div><label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required minLength={8}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} className="field" />
        {mode === 'login' && <Link href="/forgot-password" className="mt-1.5 inline-block text-xs text-brand underline">Forgot password?</Link>}</div>
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">{notice}</p>}
      <button disabled={busy} className="btn w-full">{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
      <p className="text-center text-sm text-muted">
        {mode === 'signup'
          ? <>Have an account? <Link href="/login" className="text-brand underline">Sign in</Link></>
          : <>New here? <Link href="/signup" className="text-brand underline">Create an account</Link></>}
      </p>
    </form>
  );
}
