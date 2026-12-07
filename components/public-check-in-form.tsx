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
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '');
  const [age, setAge] = useState('25');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!services.some((service) => service.id === serviceId)) {
      setError('Select a service offered at this branch.');
      return;
    }
    if (!requestRef.current) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      requestRef.current = {
        key: crypto.randomUUID(),
        accessToken: Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
      };
    }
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
          serviceId,
          recipientAge: Number(age)
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(result.error?.message ?? 'We could not check you in. Please ask reception for help.');
        return;
      }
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
        <label className="block text-sm">Your name / parent or guardian<input className="field mt-1" autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => { setName(event.target.value); if (!recipientName) setRecipientName(event.target.value); }} /></label>\n        <label className="block text-sm">Name of the person receiving the service<input className="field mt-1" required minLength={2} maxLength={80} value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></label>
        <label className="block text-sm">Mobile number<input className="field mt-1" autoComplete="tel" inputMode="tel" placeholder="0712 345 678" required value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <label className="block text-sm">Email (optional)<input className="field mt-1" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="block text-sm">Service<select className="field mt-1" required value={serviceId} onChange={(event) => setServiceId(event.target.value)}>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.duration_min} min</option>)}</select></label>
        <label className="block text-sm">Age of the person receiving the service<input className="field mt-1" type="number" min={0} max={120} step={1} required value={age} onChange={(event) => setAge(event.target.value)} /></label>
        <p className="text-xs text-muted">The salon's configured age categories determine the price. The price is confirmed before any appointment is accepted or payment is requested.</p>
        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? 'Checking you in…' : 'Join the waiting queue'}</button>
      </>}
    </form>
  );
}
