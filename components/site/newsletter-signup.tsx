'use client';

import { useState } from 'react';

export function NewsletterSignup() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage(''); setError(false);
    try {
      const response = await fetch('/api/marketing/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'site_footer' }),
      });
      const result = await response.json();
      setMessage(result.message ?? 'Please check your inbox for a confirmation link.');
      setError(!response.ok);
      if (response.ok) setEmail('');
    } catch {
      setMessage('Could not submit your request. Please try again.');
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="newsletter-title" className="max-w-sm text-sm">
      <h2 id="newsletter-title" className="label">Salon news and offers</h2>
      <p className="mt-2 text-muted">Occasional salon updates and special offers. Confirm your email before we send marketing messages. Unsubscribe any time.</p>
      <form onSubmit={submit} className="mt-3 space-y-2">
        <label htmlFor="newsletter-email" className="sr-only">Email address</label>
        <input id="newsletter-email" type="email" autoComplete="email" required maxLength={254}
          value={email} onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com" className="field w-full" />
        <button type="submit" disabled={busy} className="btn w-full">{busy ? 'Submitting…' : 'Subscribe'}</button>
      </form>
      {message && <p role={error ? 'alert' : 'status'} className={`mt-2 text-xs ${error ? 'text-danger' : 'text-muted'}`}>{message}</p>}
    </section>
  );
}
