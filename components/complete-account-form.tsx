'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { PasswordInput } from '@/components/auth/password-input';

export function CompleteAccountForm({ guestBooking }: { guestBooking: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function finish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (!passwordSaved && password !== confirm) return setError('Your passwords do not match.');
    setBusy(true);
    const client = createClient();
    if (!passwordSaved) {
      const { error: passwordError } = await client.auth.updateUser({ password });
      if (passwordError) {
        setBusy(false);
        setError('We could not save your password. Your email is verified; try again or use password recovery.');
        return;
      }
      setPasswordSaved(true);
    }
    if (guestBooking) {
      const claim = await fetch('/api/v1/public/guest-booking/claim', { method: 'POST' });
      if (!claim.ok) {
        const body = await claim.json().catch(() => ({}));
        setBusy(false);
        setNotice(body.error?.message || 'Your password is saved. Your appointment is still waiting to be linked; retry below.');
        return;
      }
    }
    setBusy(false);
    router.replace(guestBooking ? '/app/customer/appointments' : '/app');
    router.refresh();
  }

  return (
    <form onSubmit={finish} className="card space-y-4">
      <p className="text-sm text-muted">{guestBooking
        ? 'Your email is verified. Choose a password to finish creating your customer account and attach your saved appointment.'
        : 'Your email is verified. Choose a password to finish setting up your account.'}</p>
      <div>
        <label className="label" htmlFor="new-password">Create password</label>
        <PasswordInput id="new-password" name="new-password" autoComplete="new-password" minLength={8} value={password} onChange={setPassword} />
      </div>
      {!passwordSaved && <div>
        <label className="label" htmlFor="confirm-new-password">Confirm password</label>
        <PasswordInput id="confirm-new-password" name="confirm-new-password" autoComplete="new-password" minLength={8} value={confirm} onChange={setConfirm} />
      </div>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}
      <button className="btn w-full" disabled={busy}>{busy ? 'Please wait…' : passwordSaved ? 'Retry linking my appointment' : 'Finish account setup'}</button>
    </form>
  );
}
