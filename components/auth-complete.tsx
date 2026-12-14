'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';
import { safeNext } from '@/lib/salon/auth';

export function AuthComplete() {
  const router = useRouter();
  const [message, setMessage] = useState('Verifying your email and connecting your booking…');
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

      if (tokenHash && (type === 'invite' || type === 'email' || type === 'signup')) {
        const result = await client.auth.verifyOtp({
          token_hash: tokenHash,
          type: type as 'invite' | 'email' | 'signup'
        });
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
        } else {
          authError = new Error('Verification link is incomplete or expired.');
        }
      }

      if (authError) {
        if (active) setError('Email verification could not be completed. Request a new verification email or contact the salon.');
        return;
      }

      // Remove verification code, token hash and guest claim token from the URL.
      window.history.replaceState({}, document.title, url.pathname);
      const claimResponse = await fetch('/api/v1/public/guest-booking/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(claimToken ? { token: claimToken } : {})
      });
      if (claimResponse.ok) {
        if (active) {
          setMessage('Your email is verified and your booking is linked.');
          router.replace('/app/customer/appointments');
          router.refresh();
        }
        return;
      }
      if (claimResponse.status === 404 && !claimToken) {
        if (active) {
          setMessage('Your email is verified.');
          router.replace(next);
          router.refresh();
        }
        return;
      }
      const responseBody = await claimResponse.json().catch(() => ({}));
      if (active) {
        setError(responseBody.error?.message ?? 'Your email is verified, but the booking claim needs another attempt. The appointment remains saved.');
      }
    }

    void complete().catch(() => {
      if (active) setError('We could not finish verification. Please try the link again or contact the salon.');
    });
    return () => { active = false; };
  }, [router]);

  return <main className="mx-auto max-w-lg px-4 py-16">
    <section className="card text-center">
      <h1 className="font-display text-2xl font-semibold">Finish setting up your account</h1>
      {error
        ? <>
            <p role="alert" className="mt-3 text-sm text-danger">{error}</p>
            <Link href="/login?next=%2Fapp%2Fcustomer%2Fappointments" className="btn mt-5">Sign in and retry booking claim</Link>
          </>
        : <p role="status" className="mt-3 text-sm text-muted">{message}</p>}
    </section>
  </main>;
}
