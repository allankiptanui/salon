'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDays, fmtDay, fmtTime, nairobiToday } from '@/lib/salon/dates';

type Staff = { id: string; name: string | null };
type Service = { id: string; name: string; description: string | null; duration_min: number; price: number; staff: Staff[] };

export function BookingWizard() {
  const router = useRouter();
  const today = nairobiToday();
  const [services, setServices] = useState<Service[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [service, setService] = useState<Service | null>(null);
  const [staffId, setStaffId] = useState('');
  const [date, setDate] = useState(addDays(today, 1));
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    fetch('/api/v1/salon/services').then((r) => r.json()).then((j) => {
      if (j.data) setServices(j.data); else setLoadError(j.error?.message ?? 'Could not load services.');
    }).catch(() => setLoadError('Could not load services.'));
  }, []);

  async function loadSlots(svc: string, st: string, d: string) {
    setSlots(null); setSlot('');
    const r = await fetch(`/api/v1/salon/slots?service=${svc}&staff=${st}&date=${d}`);
    const j = await r.json().catch(() => ({}));
    setSlots(r.ok ? j.data : []);
  }
  useEffect(() => { if (service && staffId && date) loadSlots(service.id, staffId, date); }, [service, staffId, date]);

  function pickService(s: Service) {
    setService(s); setSlot(''); setError(''); key.current = crypto.randomUUID();
    setStaffId(s.staff.length === 1 ? s.staff[0].id : '');
  }

  async function confirm() {
    if (!service || !staffId || !slot) return;
    setBusy(true); setError('');
    const r = await fetch('/api/v1/salon/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
      body: JSON.stringify({ serviceId: service.id, staffId, startsAt: slot, notes: notes || undefined })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { router.push('/app/customer/appointments?booked=1'); router.refresh(); return; }
    setError(j.error?.message ?? 'Could not book. Please try again.');
    if (r.status === 409) { key.current = crypto.randomUUID(); loadSlots(service.id, staffId, date); }
  }

  if (loadError) return <p role="alert" className="card text-sm text-danger">{loadError}</p>;
  if (!services) return <p className="text-sm text-muted">Loading services…</p>;
  if (!services.length) return <p className="card text-sm text-muted">No services are available yet.</p>;

  const chosenStaff = service?.staff.find((s) => s.id === staffId);

  return (
    <div className="space-y-8">
      <section>
        <h2 className="label">1. Choose a service</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {services.map((s) => (
            <button key={s.id} type="button" aria-pressed={service?.id === s.id} onClick={() => pickService(s)}
              className={`card text-left transition ${service?.id === s.id ? 'border-brand ring-2 ring-brand/30' : 'hover:border-brand/50'}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="font-medium">{s.name}</span><span className="text-sm text-brand">KES {s.price.toLocaleString()}</span>
              </div>
              {s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
              <p className="mt-2 text-xs text-muted">{s.duration_min} min</p>
            </button>
          ))}
        </div>
      </section>

      {service && (
        <section>
          <h2 className="label">2. Choose your stylist</h2>
          {service.staff.length === 0 ? (
            <p className="card text-sm text-muted">No stylist offers this service right now.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {service.staff.map((st) => (
                <button key={st.id} type="button" aria-pressed={staffId === st.id} onClick={() => { setStaffId(st.id); setSlot(''); }}
                  className={`rounded-full border px-4 py-2 text-sm ${staffId === st.id ? 'border-brand bg-brand/10' : 'border-fg/20 hover:border-brand/50'}`}>
                  {st.name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {service && staffId && (
        <section>
          <h2 className="label">3. Pick a date and time</h2>
          <input type="date" className="field max-w-xs" value={date} min={today} max={addDays(today, 30)}
            onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
          <p className="mt-2 text-sm text-muted">{fmtDay(date)}</p>
          <div className="mt-3">
            {slots === null ? <p className="text-sm text-muted">Checking availability…</p>
              : slots.length === 0 ? <p className="card text-sm text-muted">No free times on this day. Try another date.</p>
              : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {slots.map((t) => (
                    <button key={t} type="button" aria-pressed={slot === t} onClick={() => setSlot(t)}
                      className={`min-h-11 rounded-xl border text-sm ${slot === t ? 'border-brand bg-brand text-brand-fg' : 'border-fg/20 hover:border-brand/50'}`}>
                      {fmtTime(t)}
                    </button>
                  ))}
                </div>
              )}
          </div>
        </section>
      )}

      {service && staffId && slot && (
        <section>
          <h2 className="label">4. Confirm</h2>
          <div className="card space-y-3">
            <p className="text-sm"><strong>{service.name}</strong> with {chosenStaff?.name}<br />
              {fmtDay(date)} at {fmtTime(slot)} · {service.duration_min} min · <strong>KES {service.price.toLocaleString()}</strong></p>
            <div><label className="label" htmlFor="notes">Notes (optional)</label>
              <textarea id="notes" className="field !min-h-20 py-2" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
            <button onClick={confirm} disabled={busy} className="btn w-full sm:w-auto">{busy ? 'Booking…' : 'Confirm booking'}</button>
            <p className="text-xs text-muted">Pay at the salon. Free cancellation up to 2 hours before.</p>
          </div>
        </section>
      )}
    </div>
  );
}
