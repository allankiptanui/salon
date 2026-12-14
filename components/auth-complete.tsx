'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';
import { safeNext } from '@/lib/salon/auth';

export function AuthComplete() {
  const router = useRouter();
  const [message, setMessage] = useState('Verifying your email…');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function complete() {
      const url = new URL(window.location.href);
      const next = safeNext(url.searchParams.get('next'), '/app/customer/appointments');
      const claimToken = url.searchParams.get('claim');
      const client = createClient();
      const tokenHash = url.searchParams.get('token_hash');
      const type = url.searchParams.get('type');
      let authError: Error | null = null;
      if (tokenHash && (type === 'invite' || type === 'email' || type === 'signup' || type === 'magiclink' || type === 'recovery')) {
        const result = await client.auth.verifyOtp({ token_hash: tokenHash, type: type as 'invite' | 'email' | 'signup' | 'magiclink' | 'recovery' });
        authError = result.error;
      } else {
        const code = url.searchParams.get('code');
        const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
        const accessToken = fragment.get('access_token');
        const refreshToken = fragment.get('refresh_token');
        if (code) {
          const result = await client.auth.exchangeCodeForSession(code);
          authError = result.error;
        } else if (accessToken && refreshToken) {
          const result = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          authError = result.error;
        } else authError = new Error('Verification link is incomplete or expired.');
      }
      if (authError) {
        if (active) setError('This verification link has expired or was already used. Request a fresh link below; your appointment remains saved.');
        return;
      }

      // Restore the opaque claim token into an HTTP-only cookie before removing
      // it from the URL. This also supports completing verification on another device.
      if (claimToken) {
        const restored = await fetch('/api/v1/public/guest-booking/restore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: claimToken })
        });
        if (!restored.ok) {
          const body = await restored.json().catch(() => ({}));
          if (active) setError(body.error?.message || 'Your email is verified, but the saved booking could not be restored. Contact the salon for help.');
          return;
        }
      }
      window.history.replaceState({}, document.title, url.pathname);
      const user = await client.auth.getUser();
      const guest = !!claimToken;
      if (active) {
        setMessage('Your email is verified. Choose a password to finish your account and link your booking.');
        router.replace(guest ? '/complete-account?guestBooking=1' : '/complete-account');
        router.refresh();
      }
    }
    void complete().catch(() => { if (active) setError('We could not finish verification. Request a fresh email link and try again.'); });
    return () => { active = false; };
  }, [router]);

  async function resend() {
    setError('');
    const response = await fetch('/api/v1/auth/guest-booking/resend', { method: 'POST' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) setError(body.error?.message || 'Could not send another verification email.');
    else setMessage('A fresh verification email has been sent. Check your inbox.');
  }

  return <main className="mx-auto max-w-lg px-4 py-16">
    <section className="card text-center">
      <h1 className="font-display text-2xl font-semibold">Finish setting up your account</h1>
      {error ? <>
        <p role="alert" className="mt-3 text-sm text-danger">{error}</p>
        <button onClick={resend} className="btn mt-5">Send a fresh verification email</button>
        <p className="mt-4 text-sm"><Link href="/login?next=%2Fapp%2Fcustomer%2Fappointments" className="text-brand underline">Already verified? Sign in or reset your password.</Link></p>
      </> : <p role="status" className="mt-3 text-sm text-muted">{message}</p>}
    </section>
  </main>;
}
