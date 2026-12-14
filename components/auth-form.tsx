'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { PasswordInput } from '@/components/auth/password-input';
import { passwordStrength, safeNext, validateAuth, type FieldErrors } from '@/lib/salon/auth';

function Err({ id, msg }: { id: string; msg?: string }) {
  return msg ? <p id={id} role="alert" className="error-text">{msg}</p> : null;
}

export function AuthForm({ mode }: { mode: 'signup' | 'login' }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [guestStatusChecked, setGuestStatusChecked] = useState(false);
  const [guestClaimRequired, setGuestClaimRequired] = useState(false);
  const [guestClaimEmail, setGuestClaimEmail] = useState('');
  const [emailValue, setEmailValue] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [errs, setErrs] = useState<FieldErrors>({});
  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const strength = passwordStrength(pw);
  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/guest-booking/status', { cache: 'no-store' })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error?.message || 'Could not check saved booking.'); return body.data; })
      .then(async (data) => {
        if (!active) return;
        if (data.required) { setGuestClaimRequired(true); setGuestClaimEmail(data.email || ''); setEmailValue(data.email || ''); }
        setGuestStatusChecked(true);
        const client = createClient();
        const { data: auth } = await client.auth.getUser();
        if (active && auth.user && data.required) {
          const claim = await fetch('/api/v1/public/guest-booking/claim', { method: 'POST' });
          if (claim.ok) { router.replace('/app/customer/appointments'); router.refresh(); }
          else { const body = await claim.json().catch(() => ({})); setError(body.error?.message || 'Sign in is complete, but your saved booking still needs to be claimed.'); }
        }
      })
      .catch(() => { if (active) setError('We could not check your saved booking. Refresh before continuing.'); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => { if (guestStatusChecked) setReady(true); }, [guestStatusChecked]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setNotice('');
    const f = new FormData(e.currentTarget);
    const values = {
      full_name: String(f.get('full_name') ?? ''),
      phone: String(f.get('phone') ?? ''),
      email: String(f.get('email') ?? '').trim(),
      password: String(f.get('password') ?? ''),
      confirm_password: String(f.get('confirm_password') ?? '')
    };
    const fieldErrors = validateAuth(mode, values);
    setErrs(fieldErrors);
    if (Object.keys(fieldErrors).length) {
      (e.currentTarget.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus();
      return;
    }

    setBusy(true);
    if (mode === 'signup') {
      try {
        const response = await fetch('/api/v1/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values)
        });
        const body = await response.json().catch(() => ({}));
        setBusy(false);
        if (!response.ok) {
          setError(body.error?.message ?? 'Could not create your account. Please try again.');
          return;
        }
        setNotice('Your verification invitation has been sent. Verify your email to complete account setup and claim your saved booking. This step is required.');
      } catch {
        setBusy(false);
        setError('Network error. Your account was not confirmed as created. Your booking remains saved.');
      }
      return;
    }

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password
    });
    if (signInError) {
      setBusy(false);
      setError('Wrong email or password, or your email address has not yet been verified.');
      return;
    }

    // A guest booking started in this browser can be claimed immediately after
    // login. The verification-email route can also pass its token cross-device.
    try {
      const response = await fetch('/api/v1/public/guest-booking/claim', { method: 'POST' });
      if (response.ok) {
        setBusy(false);
        router.replace('/app/customer/appointments');
        router.refresh();
        return;
      }
      if (response.status !== 404 || guestClaimRequired) {
        const body = await response.json().catch(() => ({}));
        setBusy(false);
        setError(body.error?.message ?? 'You are signed in, but the guest booking could not be claimed. It remains saved.');
        return;
      }
    } catch {
      setBusy(false);
      setError('You are signed in, but the booking claim could not be checked. Sign in again to retry; your booking remains saved.');
      return;
    }

    setBusy(false);
    router.replace(next);
    router.refresh();
  }

  const mark = (key: keyof FieldErrors) => errs[key]
    ? { 'aria-invalid': true as const, 'aria-describedby': key + '-err' }
    : {};

  return (
    <form onSubmit={onSubmit} method="post" noValidate className="space-y-5">
      {mode === 'signup' && <>
        <div>
          <label className="label" htmlFor="full_name">Full name</label>
          <input id="full_name" name="full_name" required maxLength={80} autoComplete="name" className="field" {...mark('full_name')} />
          <Err id="full_name-err" msg={errs.full_name} />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone (optional)</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="0712 345 678" className="field" {...mark('phone')} />
          <Err id="phone-err" msg={errs.phone} />
        </div>
      </>}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" value={guestClaimRequired ? guestClaimEmail : emailValue} onChange={(event) => setEmailValue(event.target.value)} readOnly={mode === 'signup' && guestClaimRequired} className="field" {...mark('email')} />
        {guestClaimRequired && <p className="help">Use the email address from your guest booking. Account creation and verification are required to manage the appointment.</p>}
        <Err id="email-err" msg={errs.email} />
      </div>
      <div>
        <div className="flex items-end justify-between">
          <label className="label" htmlFor="password">Password</label>
          {mode === 'login' && <Link href="/forgot-password" className="mb-1.5 text-xs text-brand underline underline-offset-4">Forgot password?</Link>}
        </div>
        <PasswordInput id="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          minLength={mode === 'signup' ? 8 : undefined} value={pw} onChange={setPw}
          describedBy={errs.password ? 'password-err' : mode === 'signup' ? 'pw-hint' : undefined} invalid={!!errs.password} />
        <Err id="password-err" msg={errs.password} />
        {mode === 'signup' && <div id="pw-hint" className="mt-2">
          <div className="flex gap-1" aria-hidden>{[1, 2, 3, 4].map((i) => <span key={i} className={'h-1 flex-1 rounded-full ' + (i <= strength.score ? (strength.score < 3 ? 'bg-danger' : 'bg-ok') : 'bg-line')} />)}</div>
          <p className="help" aria-live="polite">{pw ? strength.label + '. ' : ''}Use at least 8 characters. A longer phrase is stronger.</p>
        </div>}
      </div>
      {mode === 'signup' && <div>
        <label className="label" htmlFor="confirm_password">Confirm password</label>
        <PasswordInput id="confirm_password" name="confirm_password" autoComplete="new-password" minLength={8}
          value={confirmPw} onChange={setConfirmPw} describedBy={errs.confirm_password ? 'confirm_password-err' : undefined}
          invalid={!!errs.confirm_password} />
        <Err id="confirm_password-err" msg={errs.confirm_password} />
      </div>}
      {guestClaimRequired && <p className="rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-sm">Your appointment is saved. Complete account setup to claim and manage it; there is no guest-only finish.</p>}
      {mode === 'signup' && <p className="help">We will email you a secure verification invitation. You must verify an email address you control before the guest booking can be linked to your account.</p>}
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">{notice}</p>}
      <button disabled={busy || !ready || !guestStatusChecked} className="btn w-full">{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
      <p className="text-center text-sm text-muted">
        {mode === 'signup'
          ? <>Have an account? <Link href={'/login' + (next !== '/app' ? '?next=' + encodeURIComponent(next) : '')} className="text-brand underline underline-offset-4">Sign in</Link></>
          : <>New here? <Link href={'/signup' + (next !== '/app' ? '?next=' + encodeURIComponent(next) : '')} className="text-brand underline underline-offset-4">Create an account</Link></>}
      </p>
    </form>
  );
}
