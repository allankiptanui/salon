'use client';

import { useState } from 'react';

export function ProfessionalVerificationResend({ email: initialEmail, next }: { email: string; next: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function resend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/v1/professionals/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, next })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(body.error?.message ?? 'We could not process that request. Please try again later.');
      } else {
        setMessage(body.data?.message ?? 'If this address has a pending professional registration, a verification email will be sent.');
      }
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={resend} className="space-y-3">
      <label className="block text-sm font-medium" htmlFor="verification-email">Email address
        <input id="verification-email" type="email" autoComplete="email" required maxLength={254}
          className="field mt-1" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      {message && <p role="status" className="text-sm text-ok">{message}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-ghost w-full" disabled={busy}>{busy ? 'Sending…' : 'Resend verification email'}</button>
    </form>
  );
}
