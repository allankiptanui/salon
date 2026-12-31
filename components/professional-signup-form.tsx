'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ProfessionalVerificationResend } from '@/components/professional-verification-resend';

type ApiError = { error?: { message?: string } };

export function ProfessionalSignupForm({ delivery, next }: { delivery: 'studio' | 'mobile' | null; next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(false);
  const [createdEmail, setCreatedEmail] = useState('');
  const loginParams = new URLSearchParams({ next });
  if (delivery) loginParams.set('delivery', delivery);
  const loginHref = `/login?${loginParams.toString()}`;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const payload = {
      first_name: String(form.get('first_name') ?? ''),
      last_name: String(form.get('last_name') ?? ''),
      phone: String(form.get('phone') ?? ''),
      email: String(form.get('email') ?? ''),
      password: String(form.get('password') ?? ''),
      confirm_password: String(form.get('confirm_password') ?? ''),
      accept_terms: form.get('accept_terms') === 'on',
      accept_privacy: form.get('accept_privacy') === 'on',
      delivery_mode: delivery
    };

    try {
      const response = await fetch('/api/v1/professionals/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await response.json().catch(() => ({})) as ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? 'Registration could not be completed. Please check your details and try again.');
        setBusy(false);
        return;
      }
      setCreatedEmail(payload.email.trim().toLowerCase());
      setCreated(true);
    } catch {
      setError('We could not confirm the registration response. Check your connection before trying again.');
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <section className="card space-y-4" aria-live="polite">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-champagne text-brand" aria-hidden>✓</div>
        <h2 className="text-xl font-semibold">Your professional account has been created</h2>
        <p className="text-sm leading-6 text-muted">
          We have requested a verification email for <strong>{createdEmail}</strong>. Open the link in that message to verify ownership of your address. You can open it on this device or another browser.
        </p>
        <p className="text-sm leading-6 text-muted">
          Professional setup stays locked until verification succeeds. Email verification does not approve your professional application or grant additional permissions. Your mobile number remains unverified and does not block onboarding after email verification.
        </p>
        <ProfessionalVerificationResend email={createdEmail} next={next} />
        <p className="text-sm text-muted">Your selected service arrangement: <span className="font-medium capitalize">{delivery ?? 'not selected'}</span>.</p>
        <Link className="btn-ghost inline-flex" href={loginHref}>Return to sign in</Link>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium" htmlFor="first_name">Legal first name
          <input id="first_name" name="first_name" className="field mt-1" autoComplete="given-name" maxLength={60} required />
        </label>
        <label className="block text-sm font-medium" htmlFor="last_name">Legal last name
          <input id="last_name" name="last_name" className="field mt-1" autoComplete="family-name" maxLength={60} required />
        </label>
      </div>
      <label className="block text-sm font-medium" htmlFor="phone">Mobile number
        <input id="phone" name="phone" type="tel" className="field mt-1" autoComplete="tel" placeholder="+254 7XX XXX XXX" maxLength={24} required />
        <span className="help">Include your country code. Kenyan numbers beginning with 07 or 01 are accepted.</span>
      </label>
      <label className="block text-sm font-medium" htmlFor="email">Email address
        <input id="email" name="email" type="email" className="field mt-1" autoComplete="email" maxLength={254} required />
      </label>
      <label className="block text-sm font-medium" htmlFor="password">Password
        <input id="password" name="password" type="password" className="field mt-1" autoComplete="new-password" minLength={8} maxLength={72} required />
      </label>
      <label className="block text-sm font-medium" htmlFor="confirm_password">Confirm password
        <input id="confirm_password" name="confirm_password" type="password" className="field mt-1" autoComplete="new-password" minLength={8} maxLength={72} required />
      </label>
      <div className="space-y-3 rounded-xl border border-line p-4">
        <label className="flex items-start gap-3 text-sm">
          <input className="mt-1" type="checkbox" name="accept_terms" required />
          <span>I have read and agree to the <Link className="text-brand underline underline-offset-4" href="/terms" target="_blank" rel="noopener noreferrer">Terms of Service</Link>.</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input className="mt-1" type="checkbox" name="accept_privacy" required />
          <span>I acknowledge the <Link className="text-brand underline underline-offset-4" href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link> and how my registration information is used.</span>
        </label>
      </div>
      <p className="rounded-lg bg-warning/5 p-3 text-xs leading-5 text-muted">These policy pages are draft versions for implementation review. They require final owner and Kenyan legal review before public launch.</p>
      <p className="text-xs leading-5 text-muted">Your legal name and contact details are used for account administration. Your public professional display name can be configured separately during onboarding.</p>
      <button className="btn w-full" disabled={busy}>{busy ? 'Creating account…' : 'Create professional account'}</button>
      <p className="text-center text-sm text-muted">Already registered? <Link href={loginHref} className="text-brand underline underline-offset-4">Sign in</Link></p>
    </form>
  );
}
