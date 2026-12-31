'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { PasswordInput } from '@/components/auth/password-input';
import { passwordStrength, safeNext, validateAuth, type FieldErrors } from '@/lib/salon/auth';

function Err({ id, msg }: { id: string; msg?: string }) { return msg ? <p id={id} role="alert" className="error-text">{msg}</p> : null; }

export function AuthForm({ mode }: { mode: 'signup' | 'login' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedDelivery = searchParams.get('delivery');
  const delivery = requestedDelivery === 'studio' || requestedDelivery === 'mobile' ? requestedDelivery : null;
  const defaultNext = delivery ? `/provider/setup?delivery=${delivery}` : '/app';
  const next = safeNext(searchParams.get('next'), defaultNext);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [errs, setErrs] = useState<FieldErrors>({});
  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const strength = passwordStrength(pw);
  useEffect(() => setReady(true), []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(''); setNotice('');
    const f = new FormData(e.currentTarget);
    const v = {
      full_name: String(f.get('full_name') ?? ''), phone: String(f.get('phone') ?? ''),
      email: String(f.get('email') ?? '').trim(), password: String(f.get('password') ?? ''),
      confirm_password: String(f.get('confirm_password') ?? '')
    };
    const fe = validateAuth(mode, v);
    setErrs(fe);
    if (Object.keys(fe).length) { (e.currentTarget.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus(); return; }
    setBusy(true);
    const supabase = createClient();

    if (mode === 'signup') {
      try {
        const response = await fetch('/api/v1/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(v)
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          setBusy(false);
          return setError(body.error?.message ?? 'Could not create your account. Please try again.');
        }
      } catch {
        setBusy(false);
        return setError('Network error. Your account was not confirmed as created. Check your connection and try again.');
      }

      const { error } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password });
      setBusy(false);
      if (error) return setNotice('Your account was created. Sign in using your email address and password to continue.');
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password });
      setBusy(false);
      if (error) return setError(error.code === 'email_not_confirmed'
        ? 'Your email address is not verified yet. Open the verification email first. Professional users can request a new link from the professional registration page.'
        : 'Wrong email or password.');
    }
    router.replace(next);
    router.refresh();
  }
  const mark = (k: keyof FieldErrors) => (errs[k] ? { 'aria-invalid': true as const, 'aria-describedby': `${k}-err` } : {});
  const continuationQuery = next !== '/app' ? `?next=${encodeURIComponent(next)}` : '';
  const signupHref = delivery
    ? `/signup/professional?delivery=${delivery}&next=${encodeURIComponent(next)}`
    : `/signup${continuationQuery}`;

  return (
    <form onSubmit={onSubmit} method="post" noValidate className="space-y-5">
      {mode === 'signup' && (
        <>
          <div><label className="label" htmlFor="full_name">Full name</label>
            <input id="full_name" name="full_name" required maxLength={80} autoComplete="name" className="field" {...mark('full_name')} /><Err id="full_name-err" msg={errs.full_name} /></div>
          <div><label className="label" htmlFor="phone">Phone (optional)</label>
            <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="0712 345 678" className="field" {...mark('phone')} /><Err id="phone-err" msg={errs.phone} /></div>
        </>
      )}
      <div><label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="field" {...mark('email')} /><Err id="email-err" msg={errs.email} /></div>
      <div>
        <div className="flex items-end justify-between"><label className="label" htmlFor="password">Password</label>
          {mode === 'login' && <Link href="/forgot-password" className="mb-1.5 text-xs text-brand underline underline-offset-4">Forgot password?</Link>}</div>
        <PasswordInput id="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={mode === 'signup' ? 8 : undefined}
          value={pw} onChange={setPw} describedBy={errs.password ? 'password-err' : mode === 'signup' ? 'pw-hint' : undefined} invalid={!!errs.password} />
        <Err id="password-err" msg={errs.password} />
        {mode === 'signup' && (
          <div id="pw-hint" className="mt-2">
            <div className="flex gap-1" aria-hidden>{[1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= strength.score ? (strength.score < 3 ? 'bg-danger' : 'bg-ok') : 'bg-line'}`} />)}</div>
            <p className="help" aria-live="polite">{pw ? `${strength.label}. ` : ''}Use at least 8 characters. A longer phrase is stronger.</p>
          </div>
        )}
      </div>
      {mode === 'signup' && <div><label className="label" htmlFor="confirm_password">Confirm password</label>
        <PasswordInput id="confirm_password" name="confirm_password" autoComplete="new-password" minLength={8}
          value={confirmPw} onChange={setConfirmPw} describedBy={errs.confirm_password ? 'confirm_password-err' : undefined} invalid={!!errs.confirm_password} />
        <Err id="confirm_password-err" msg={errs.confirm_password} />
      </div>}
      {mode === 'signup' && <p className="help">Email confirmation and SMS verification are temporarily disabled. Use an email address you control; ownership verification will be restored before production launch.</p>}
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">{notice}</p>}
      <button disabled={busy || !ready} className="btn w-full">{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
      <p className="text-center text-sm text-muted">
        {mode === 'signup'
          ? <>Have an account? <Link href={`/login${continuationQuery}`} className="text-brand underline underline-offset-4">Sign in</Link></>
          : <>New here? <Link href={signupHref} className="text-brand underline underline-offset-4">Create an account</Link></>}
      </p>
    </form>
  );
}
