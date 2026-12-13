'use client';

import { useEffect, useState } from 'react';

type Status = {
  queueNumber: string;
  status: string;
  position: number;
  branch: string;
  service: string;
  checkedInAt: string;
  price: number;
  currency: string;
  appointmentCreated: boolean;
};

const labels: Record<string, string> = {
  waiting: 'Waiting in queue', called: 'Reception is calling you', offered: 'Appointment offered',
  converted: 'Appointment accepted', in_service: 'Your service has started', completed: 'Visit completed',
  left: 'Marked as left', cancelled: 'Queue entry cancelled', expired: 'Queue entry expired'
};

export function PublicQueueStatus({ accessToken }: { accessToken: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/v1/public/queue/${encodeURIComponent(accessToken)}`, { cache: 'no-store' });
        const result = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) setError(result.error?.message ?? 'Queue status is unavailable.');
        else { setStatus(result.data); setError(''); }
      } catch {
        if (active) setError('Connection interrupted. We will try again automatically.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(load, 10000);
    return () => { active = false; window.clearInterval(interval); };
  }, [accessToken]);

  const terminal = status && ['completed', 'left', 'cancelled', 'expired'].includes(status.status);
  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-10">
      <header className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">Live queue</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Your place in line</h1>
        <p className="mt-2 text-sm text-muted">This private link shows only your check-in.</p>
      </header>
      {loading && !status ? <div className="card text-center text-sm text-muted">Loading your queue…</div> : null}
      {error && <p role="alert" className="card text-sm text-danger">{error}</p>}
      {status && <>
        <section className="card space-y-3 text-center">
          <p className="text-xs uppercase tracking-wide text-muted">{status.branch}</p>
          <p className="text-5xl font-semibold tracking-tight">{status.queueNumber}</p>
          <p className="text-lg font-semibold">{labels[status.status] ?? status.status}</p>
          {status.position > 0 && <p className="text-sm text-muted">You are currently {status.position === 1 ? 'next' : `number ${status.position}`} in the active queue.</p>}
          <div className="rounded-xl bg-surface p-3 text-left">
            <p className="text-sm font-medium">{status.service}</p>
            <p className="mt-1 text-sm">Price: {status.currency} {status.price.toLocaleString()}</p>
            <p className="mt-1 text-xs text-muted">Checked in {new Date(status.checkedInAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}</p>
          </div>
          {status.status === 'offered' && <p className="text-sm">Reception has prepared an appointment offer. Please check the message sent to your phone or ask reception to continue.</p>}
          {status.appointmentCreated && <p className="text-sm">Your queue entry is linked to an appointment.</p>}
          {terminal && <p className="text-sm text-muted">This queue entry is no longer active. Please ask reception if you need further assistance.</p>}
        </section>
        <p className="text-center text-xs text-muted">Status refreshes automatically every 10 seconds. Estimated wait times are shown only when the salon can calculate a reliable estimate.</p>
      </>}
    </main>
  );
}
