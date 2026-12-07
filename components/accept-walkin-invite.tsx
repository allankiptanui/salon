'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function AcceptWalkinInvite({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function accept() {
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/v1/public/booking-invites/${encodeURIComponent(token)}/accept`, { method: 'POST' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error?.message ?? 'Could not accept this invitation.'); return; }
      router.replace(`/app/customer/appointments?booking=${result.data.appointmentId}`);
      router.refresh();
    } catch {
      setError('Connection interrupted. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return <div className="space-y-3">
    {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
    <button className="btn w-full" disabled={busy} onClick={accept}>{busy ? 'Creating your booking…' : 'Accept appointment and continue to deposit'}</button>
  </div>;
}
