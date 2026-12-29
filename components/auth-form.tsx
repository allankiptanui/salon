'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { PasswordInput } from '@/components/auth/password-input';
import { isPlatformOwnerPath, passwordStrength, safeNext, validateAuth, type FieldErrors } from '@/lib/salon/auth';

function Err({ id, msg }: { id: string; msg?: string }) { return msg ? <p id={id} role="alert" className="error-text">{msg}</p> : null; }

function validateGuestSignup(v: { full_name: string; phone: string; email: string }) {
  const errors: FieldErrors = {};
  if (v.full_name.trim().length < 2) errors.full_name = 'Please enter your full name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) errors.email = 'Enter a valid email address.';
  const digits = v.phone.replace(/[\s()+-]/g, '');
  if (digits && !/^\d{9,15}$/.test(digits)) errors.phone = 'Use digits only, for example 0712 345 678.';
  return errors;
}

type MfaStep = 'password' | 'challenge' | 'enroll';

export function AuthForm({ mode }: { mode: 'signup' | 'login' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedDelivery = searchParams.get('delivery');
  const delivery = requestedDelivery === 'studio' || requestedDelivery === 'mobile' ? requestedDelivery : null;
  const defaultNext = delivery ? `/provider/setup?delivery=${delivery}` : '/app';
  const next = safeNext(searchParams.get('next'), defaultNext);
  const salonSlug = searchParams.get('salon') ?? undefined;
  const ownerSignIn = mode === 'login' && isPlatformOwnerPath(next);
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
  const [mfaStep, setMfaStep] = useState<MfaStep>('password');
  const [factorId, setFactorId] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const strength = passwordStrength(pw);
  useEffect(() => {
    let active = true;
    async function checkGuestBooking() {
      try {
        const response = await fetch('/api/v1/public/guest-booking/status', { cache: 'no-store' });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error?.message || 'Could not check saved booking.');
        if (active && body.data?.required) {
          setGuestClaimRequired(true);
          setGuestClaimEmail(body.data.email || '');
          setEmailValue(body.data.email || '');
        }
      } catch (reason) {
        // If signup cannot inspect a present claim token, keep the guest
        // verification flow; the server will fail closed until lookup recovers.
        if (active && mode === 'signup') setGuestClaimRequired(true);
        if (active) setError(reason instanceof Error ? reason.message : 'We could not check your saved booking. Refresh before continuing.');
      }

      try {
        const client = createClient();
        const { data: auth } = await client.auth.getUser();
        if (active && auth.user) {
          const claim = await fetch('/api/v1/public/guest-booking/claim', { method: 'POST' });
          if (claim.ok) {
            setError('');
            router.replace('/app/customer/appointments');
            router.refresh();
            return;
          }
          if (claim.status !== 404) {
            const body = await claim.json().catch(() => ({}));
            setError(body.error?.message || 'Sign in is complete, but your saved booking still needs to be claimed.');
          }
        }
      } catch {
        if (active) setError('We could not check your saved booking. Refresh before continuing.');
      }
      if (active) setGuestStatusChecked(true);
    }
    void checkGuestBooking();
    return () => { active = false; };
  }, [mode, router]);

  useEffect(() => { if (guestStatusChecked) setReady(true); }, [guestStatusChecked]);

  async function beginOwnerMfa(supabase: ReturnType<typeof createClient>) {
    const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.currentLevel === 'aal2') {
      router.replace(next);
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
      router.replace(next);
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
    const guestSignup = mode === 'signup' && guestClaimRequired;
    const fe = guestSignup ? validateGuestSignup(v) : validateAuth(mode, v);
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
          body: JSON.stringify(guestSignup ? { full_name: v.full_name, phone: v.phone, email: v.email, ...(salonSlug ? { salonSlug } : {}) } : { ...v, ...(salonSlug ? { salonSlug } : {}) })
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          setBusy(false);
          return setError(body.error?.message ?? 'Could not create your account. Please try again.');
        }
        if (guestSignup) {
          setBusy(false);
          setNotice('A secure verification email has been sent. Verify your email, then choose your password to finish account setup and claim your saved booking.');
          return;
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
      try {
        const claim = await fetch('/api/v1/public/guest-booking/claim', { method: 'POST' });
        if (claim.ok) {
          setBusy(false);
          router.replace('/app/customer/appointments');
          router.refresh();
          return;
        }
        if (claim.status !== 404 || guestClaimRequired) {
          const body = await claim.json().catch(() => ({}));
          setBusy(false);
          setError(body.error?.message || 'You are signed in, but the guest booking could not be claimed. It remains saved.');
          return;
        }
      } catch {
        setBusy(false);
        setError('You are signed in, but the booking claim could not be checked. Sign in again to retry; your booking remains saved.');
        return;
      }
      if (ownerSignIn) {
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
    router.replace(next);
    router.refresh();
  }

  const mark = (k: keyof FieldErrors) => (errs[k] ? { 'aria-invalid': true as const, 'aria-describedby': `${k}-err` } : {});
  const continuationParams = new URLSearchParams();
  if (next !== '/app') continuationParams.set('next', next);
  if (salonSlug) continuationParams.set('salon', salonSlug);
  const continuationQuery = continuationParams.size ? `?${continuationParams.toString()}` : '';
  const signupHref = delivery
    ? `/signup/professional?delivery=${delivery}&next=${encodeURIComponent(next)}`
    : `/signup${continuationQuery}`;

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
        <input id="email" name="email" type="email" required autoComplete="email" value={guestClaimRequired && guestClaimEmail ? guestClaimEmail : emailValue} onChange={(event) => setEmailValue(event.target.value)} readOnly={guestClaimRequired && !!guestClaimEmail} className="field" {...mark('email')} />
        {guestClaimRequired && <p className="help">Use the email address from your saved booking. Verify that address to claim the appointment.</p>}<Err id="email-err" msg={errs.email} /></div>
      {(mode === 'login' || !guestClaimRequired) && <div>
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
      </div>}
      {mode === 'signup' && !guestClaimRequired && <div><label className="label" htmlFor="confirm_password">Confirm password</label>
        <PasswordInput id="confirm_password" name="confirm_password" autoComplete="new-password" minLength={8}
          value={confirmPw} onChange={setConfirmPw} describedBy={errs.confirm_password ? 'confirm_password-err' : undefined} invalid={!!errs.confirm_password} />
        <Err id="confirm_password-err" msg={errs.confirm_password} />
      </div>}
      {mode === 'signup' && (guestClaimRequired ? <p className="help">Your appointment is saved. Verify your email to finish setting up your customer account and claim the booking. You will choose your password after verification.</p> : <p className="help">Email confirmation and SMS verification are temporarily disabled. Use an email address you control; ownership verification will be restored before production launch.</p>)}
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">{notice}</p>}
      {notice && guestClaimRequired && mode === 'signup' && <button type="button" className="text-sm text-brand underline" onClick={async () => {
        setBusy(true); setError('');
        try {
          const response = await fetch('/api/v1/auth/guest-booking/resend', { method: 'POST' });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) setError(body.error?.message || 'Could not resend the verification email.');
          else setNotice('A fresh verification email has been sent. Check your inbox and spam folder.');
        } catch { setError('Could not contact the email service. Your booking remains saved; try again.'); }
        finally { setBusy(false); }
      }}>Resend verification email</button>}
      <button disabled={busy || !ready || !guestStatusChecked} className="btn w-full">{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
      <p className="text-center text-sm text-muted">
        {mode === 'signup'
          ? <>Have an account? <Link href={`/login${continuationQuery}`} className="text-brand underline underline-offset-4">Sign in</Link></>
          : <>New here? <Link href={signupHref} className="text-brand underline underline-offset-4">Create an account</Link></>}
      </p>
    </form>
  );
}
