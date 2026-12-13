'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Service = { id: string; name: string; duration_min: number };
export function PublicCheckInForm({ token, branchName, services }: { token: string; branchName: string; services: Service[] }) {
  const router = useRouter();
  const requestRef = useRef<{ key: string; accessToken: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notificationChannel, setNotificationChannel] = useState<'sms'|'whatsapp'|'email'|'none'>('sms');
  const [transactionalConsent, setTransactionalConsent] = useState(false);
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '');
  const [age, setAge] = useState('25');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (notificationChannel !== 'none' && !transactionalConsent) { setError('Consent to transactional booking updates or select no messages.'); return; }
    if (notificationChannel === 'email' && !email.trim()) { setError('Enter an email address for email updates.'); return; }
    if (!services.some((service) => service.id === serviceId)) {
      setError('Select a service offered at this branch.');
      return;
    }
    if (!requestRef.current) {
      const storageKey = `lilland:pending-checkin:${token}`;
      try {
        const saved = sessionStorage.getItem(storageKey);
        if (saved) requestRef.current = JSON.parse(saved) as { key: string; accessToken: string };
      } catch { /* Storage may be unavailable; the in-memory idempotency key still protects retries. */ }
      if (!requestRef.current) {
        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        requestRef.current = {
          key: crypto.randomUUID(),
          accessToken: Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
        };
      }
    }
    try { sessionStorage.setItem(`lilland:pending-checkin:${token}`, JSON.stringify(requestRef.current)); } catch {}
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/public/check-in/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': requestRef.current.key,
          'X-Queue-Access-Token': requestRef.current.accessToken
        },
        body: JSON.stringify({
          customerName: name,
          recipientName,
          phone,
          email: email || undefined,
          notificationChannel,
          transactionalConsent,
          serviceId,
          recipientAge: Number(age)
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (result.error?.code === 'idempotency_key_conflict') {
          requestRef.current = null;
          try { sessionStorage.removeItem(`lilland:pending-checkin:${token}`); } catch {}
        }
        setError(result.error?.message ?? 'We could not check you in. Please ask reception for help.');
        return;
      }
      try { sessionStorage.removeItem(`lilland:pending-checkin:${token}`); } catch {}
      router.replace(`/queue/${requestRef.current.accessToken}`);
    } catch {
      setError('Network error. Retry without refreshing this page so your check-in is not duplicated.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <div>
        <p className="text-sm text-muted">Checking in at</p>
        <h2 className="text-xl font-semibold">{branchName}</h2>
        <p className="mt-1 text-sm text-muted">No account is needed to join the walk-in queue. You can create one later if you accept an appointment offer.</p>
      </div>
      {!services.length ? <p className="rounded-xl border border-line p-3 text-sm text-muted">Online check-in is not available because this branch has no active services. Please ask reception for help.</p> : <>
        <label className="block text-sm">Your name / parent or guardian<input className="field mt-1" autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => { setName(event.target.value); if (!recipientName) setRecipientName(event.target.value); }} /></label>
        <label className="block text-sm">Name of the person receiving the service<input className="field mt-1" required minLength={2} maxLength={80} value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></label>
        <label className="block text-sm">Mobile number<input className="field mt-1" autoComplete="tel" inputMode="tel" placeholder="0712 345 678" required value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <label className="block text-sm">Email (required when email updates are selected)<input className="field mt-1" type="email" autoComplete="email" required={notificationChannel === 'email'} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label className="block text-sm">Booking update channel<select className="field mt-1" value={notificationChannel} onChange={(event) => setNotificationChannel(event.target.value as 'sms'|'whatsapp'|'email'|'none')}><option value="sms">SMS text message</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="none">No messages (ask reception)</option></select></label>
      {notificationChannel !== 'none' && <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" checked={transactionalConsent} onChange={(event) => setTransactionalConsent(event.target.checked)} /><span>I agree to receive transactional queue and booking updates through the selected channel. This is not marketing consent.</span></label>}
        <label className="block text-sm">Service<select className="field mt-1" required value={serviceId} onChange={(event) => setServiceId(event.target.value)}>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.duration_min} min</option>)}</select></label>
        <label className="block text-sm">Age of the person receiving the service<input className="field mt-1" type="number" min={0} max={120} step={1} required value={age} onChange={(event) => setAge(event.target.value)} /></label>
        <p className="text-xs text-muted">The salon's configured age categories determine the price. The price is confirmed before any appointment is accepted or payment is requested.</p>
        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? 'Checking you in…' : 'Join the waiting queue'}</button>
      </>}
    </form>
  );
}
