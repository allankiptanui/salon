'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { PasswordInput } from '@/components/auth/password-input';
import { isPlatformOwnerPath, passwordStrength, safeNext, validateAuth, type FieldErrors } from '@/lib/salon/auth';

function Err({ id, msg }: { id: string; msg?: string }) { return msg ? <p id={id} role="alert" className="error-text">{msg}</p> : null; }

type MfaStep = 'password' | 'challenge' | 'enroll';

export function AuthForm({ mode, fallbackNext, signupHref: signupOverride }: { mode: 'signup' | 'login'; fallbackNext?: string; signupHref?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedDelivery = searchParams.get('delivery');
  const delivery = requestedDelivery === 'studio' || requestedDelivery === 'mobile' ? requestedDelivery : null;
  const defaultNext = delivery ? `/provider/setup?delivery=${delivery}` : fallbackNext ?? '/app';
  const next = safeNext(searchParams.get('next'), defaultNext);
  // Where to go after sign in. The platform owner is sent to the control centre.
  const destination = useRef(next);
  const ownerSignIn = mode === 'login' && isPlatformOwnerPath(next);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [errs, setErrs] = useState<FieldErrors>({});
  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [mfaStep, setMfaStep] = useState<MfaStep>('password');
  const [factorId, setFactorId] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const strength = passwordStrength(pw);
  useEffect(() => setReady(true), []);

  async function beginOwnerMfa(supabase: ReturnType<typeof createClient>) {
    const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.currentLevel === 'aal2') {
      router.replace(destination.current);
      router.refresh();
      return;
    }

    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError) throw factorsError;
    const verified = factors.totp.find((factor) => factor.status === 'verified');
    let selectedFactorId = verified?.id;

    if (!selectedFactorId) {
      // Recover only the platform-owner flow's exact pending factor through a
      // server-side Admin API. The endpoint derives the user from verified
      // session claims and independently checks the platform-owner registry.
      const recoveryResponse = await fetch('/api/platform-owner/mfa/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (!recoveryResponse.ok) {
        throw new Error('Could not safely recover the pending platform-owner authenticator. Please try again or contact support.');
      }

      const { data: enrollment, error: enrollmentError } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Lilland platform owner'
      });
      if (enrollmentError) throw enrollmentError;
      selectedFactorId = enrollment.id;
      setQrCode(enrollment.totp.qr_code);
      setSecret(enrollment.totp.secret);
    }

    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
      factorId: selectedFactorId
    });
    if (challengeError) throw challengeError;
    setFactorId(selectedFactorId);
    setChallengeId(challenge.id);
    setMfaStep(verified ? 'challenge' : 'enroll');
    setNotice(verified
      ? 'Enter the current code from your authenticator app.'
      : 'Scan the QR code with an authenticator app, then enter its six-digit code to verify enrollment.');
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    if (mfaStep !== 'password') {
      if (!/^\d{6}$/.test(code)) {
        setError('Enter the six-digit code from your authenticator app.');
        return;
      }
      setBusy(true);
      const supabase = createClient();
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code
      });
      if (verifyError) {
        const { data: renewedChallenge, error: renewalError } = await supabase.auth.mfa.challenge({ factorId });
        setBusy(false);
        if (renewalError) {
          setMfaStep('password');
          setFactorId('');
          setChallengeId('');
          setQrCode('');
          setSecret('');
          return setError('The authenticator factor is no longer available. Sign in again to restart enrollment or contact support.');
        }
        setChallengeId(renewedChallenge.id);
        return setError('The code was invalid or the challenge expired. A fresh challenge is ready; enter a current six-digit code.');
      }
      const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
      const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setBusy(false);
      if (claimsError || assuranceError || claimsData?.claims?.aal !== 'aal2' || assurance.currentLevel !== 'aal2') {
        return setError('Second-factor verification did not establish an AAL2 session. Sign in again or contact support.');
      }
      router.replace(destination.current);
      router.refresh();
      return;
    }

    setNotice('');
    const f = new FormData(e.currentTarget);
    const v = {
      full_name: String(f.get('full_name') ?? ''),
      phone: String(f.get('phone') ?? ''),
      email: String(f.get('email') ?? '').trim(),
      password: String(f.get('password') ?? ''),
      confirm_password: String(f.get('confirm_password') ?? '')
    };
    const fe = validateAuth(mode, v);
    setErrs(fe);
    if (Object.keys(fe).length) {
      (e.currentTarget.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus();
      return;
    }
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

      const { error: signInError } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password });
      setBusy(false);
      if (signInError) return setNotice('Your account was created. Sign in using your email address and password to continue.');
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password });
      if (signInError) {
        setBusy(false);
        return setError('Wrong email or password.');
      }
      // However the owner reached this form, ask for the second factor.
      let isOwner = ownerSignIn;
      destination.current = next;
      if (!isOwner) {
        try {
          const status = await fetch('/api/platform-owner/status', { cache: 'no-store' });
          isOwner = status.ok && (await status.json()).owner === true;
        } catch {
          // The owner pages enforce the second factor themselves, so ordinary sign in carries on.
        }
        if (isOwner && next === '/app') destination.current = '/platform-owner';
      }
      if (isOwner) {
        try {
          await beginOwnerMfa(supabase);
        } catch (mfaError) {
          const detail = mfaError instanceof Error ? mfaError.message : '';
          setError(detail
            ? `Could not start platform-owner MFA: ${detail}. Your session has not been granted platform-owner access.`
            : 'Could not start platform-owner MFA. Your session has not been granted platform-owner access. Try again or contact support.');
        } finally {
          setBusy(false);
        }
        return;
      }
      setBusy(false);
    }
    router.replace(destination.current);
    router.refresh();
  }

  const mark = (k: keyof FieldErrors) => (errs[k] ? { 'aria-invalid': true as const, 'aria-describedby': `${k}-err` } : {});
  const continuationQuery = next !== '/app' ? `?next=${encodeURIComponent(next)}` : '';
  const signupHref = signupOverride ?? (delivery
    ? `/signup/professional?delivery=${delivery}&next=${encodeURIComponent(next)}`
    : `/signup${continuationQuery}`);

  if (mfaStep !== 'password') {
    return (
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">{mfaStep === 'enroll' ? 'Set up an authenticator' : 'Verify your identity'}</h2>
          <p className="help">Platform-owner access requires a verified second factor. This step does not change your Salon admin role.</p>
          {mfaStep === 'enroll' && qrCode && <div className="flex justify-center rounded-xl border border-line bg-white p-4"><img src={qrCode} alt="Authenticator enrollment QR code" className="h-48 w-48" /></div>}
          {mfaStep === 'enroll' && secret && <p className="break-all text-xs text-muted">Manual setup key: <span className="font-mono">{secret}</span></p>}
          <label className="label" htmlFor="owner-mfa-code">Six-digit authenticator code</label>
          <input id="owner-mfa-code" name="owner-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="field tracking-[0.35em]" required />
        </div>
        {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        {notice && <p role="status" className="rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">{notice}</p>}
        <button disabled={busy || code.length !== 6} className="btn w-full">{busy ? 'Verifying…' : mfaStep === 'enroll' ? 'Verify and enable MFA' : 'Verify and continue'}</button>
      </form>
    );
  }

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
