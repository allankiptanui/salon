'use client';

import { useState } from 'react';

export function NewsletterForm() {
  const [email,setEmail] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage(''); setError(false);
    try {
      const response = await fetch('/api/marketing/subscribe', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email,source:'website_footer'})
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Could not submit your request.');
      setMessage(result.message ?? 'Check your inbox for a confirmation link.');
      setEmail('');
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : 'Could not submit your request.');
    } finally { setBusy(false); }
  }

  return (
    <div className="text-sm">
      <p className="label">Salon news and offers</p>
      <p className="mb-3 text-muted">Occasional updates and promotions. Confirm your email to subscribe. Unsubscribe any time.</p>
      <form onSubmit={submit} className="space-y-2">
        <label className="sr-only" htmlFor="newsletter-email">Email address</label>
        <input id="newsletter-email" name="email" type="email" required maxLength={254}
          autoComplete="email" placeholder="you@example.com" value={email}
          onChange={(e)=>setEmail(e.target.value)} className="field w-full" />
        <button disabled={busy} className="btn w-full">{busy ? 'Submitting…' : 'Subscribe'}</button>
      </form>
      {message && <p role={error?'alert':'status'} className={`mt-2 text-xs ${error?'text-danger':'text-muted'}`}>{message}</p>}
    </div>
  );
}
