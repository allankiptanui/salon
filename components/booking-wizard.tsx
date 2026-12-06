'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CalendarPlus, Check } from 'lucide-react';
import { addDays, fmtDay, fmtTime, nairobiToday } from '@/lib/salon/dates';
import { groupSlots } from '@/lib/salon/calendar';
import { duration, initials, kes } from '@/lib/salon/format';
import { makeIcs } from '@/lib/salon/ics';
import { DatePicker } from '@/components/ui/date-picker';
import { CardSkeleton } from '@/components/ui/skeleton';

type Staff = { id: string; name: string | null; photo?: string | null };
type Service = { id: string; name: string; description: string | null; duration_min: number; price: number; image?: string | null; staff: Staff[] };
type Me = { name: string; email: string; phone: string };
const STEPS = ['Service', 'Stylist', 'Date and time', 'Review'] as const;

export function BookingWizard({ cancelHours = 2, me, salonName = 'Lilland Salon', address = '' }: { cancelHours?: number; me?: Me; salonName?: string; address?: string }) {
  const router = useRouter();
  const today = nairobiToday();
  const [step, setStep] = useState(0);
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
  const [done, setDone] = useState(false);
  const [appointmentId, setAppointmentId] = useState('');
  const [paymentPhone, setPaymentPhone] = useState(me?.phone ?? '');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentStarted, setPaymentStarted] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');
  const key = useRef(crypto.randomUUID());
  const head = useRef<HTMLHeadingElement>(null);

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
  useEffect(() => { if (service && staffId && step === 2) loadSlots(service.id, staffId, date); }, [service, staffId, date, step]);
  // move focus to the step heading so keyboard and screen-reader users land in the right place
  useEffect(() => { head.current?.focus(); }, [step, done]);

  function pickService(s: Service) {
    setService(s); setSlot(''); setError(''); key.current = crypto.randomUUID();
    if (s.staff.length === 1) { setStaffId(s.staff[0].id); setStep(2); } else { setStaffId(''); setStep(1); }
  }

  async function confirm() {
    if (!service || !staffId || !slot) return;
    setBusy(true); setError('');
    const r = await fetch('/api/v1/salon/appointments', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
      body: JSON.stringify({ serviceId: service.id, staffId, startsAt: slot, notes: notes || undefined })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok && j.data?.id) { setAppointmentId(j.data.id); setPaymentPhone(me?.phone ?? ''); setPaymentStarted(true); setPaymentMessage('Your appointment is reserved. Complete the M-PESA payment to confirm payment.'); router.refresh(); return; }
    setError(j.error?.message ?? 'Could not book. Please try again.');
    if (r.status === 409) { key.current = crypto.randomUUID(); setStep(2); }   // slot was taken: back to the times
  }

  async function startMpesaPayment() {
    if (!appointmentId || !paymentPhone.trim()) { setPaymentMessage('Enter the M-PESA phone number.'); return; }
    setPaymentBusy(true); setPaymentMessage('');
    const r = await fetch('/api/v1/payments/mpesa/stk-push', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointmentId, phone: paymentPhone.trim() })
    });
    const j = await r.json().catch(() => ({}));
    setPaymentBusy(false);
    if (r.ok) setPaymentMessage(j.data?.message ?? 'M-PESA prompt sent. Enter your PIN on your phone, then check payment status.');
    else setPaymentMessage(j.error?.message ?? 'Could not start M-PESA payment. Please try again.');
  }

  async function checkPaymentStatus() {
    if (!appointmentId) return;
    setPaymentBusy(true);
    const r = await fetch('/api/v1/payments/mpesa/status?appointmentId=' + encodeURIComponent(appointmentId));
    const j = await r.json().catch(() => ({}));
    setPaymentBusy(false);
    if (r.ok && j.data?.paymentStatus === 'paid') { setDone(true); setPaymentStarted(false); setPaymentMessage('Payment received.'); router.refresh(); }
    else if (r.ok && j.data?.transactionStatus === 'failed') setPaymentMessage(j.data?.message || 'Payment was not completed. You can try again.');
    else setPaymentMessage('Payment is still pending. Complete the prompt on your phone and check again.');
  }

  function downloadIcs() {
    if (!service || !slot) return;
    const ics = makeIcs({ uid: key.current, title: `${service.name} at ${salonName}`, startIso: slot, durationMin: service.duration_min, location: address || undefined, description: `With ${stylist?.name ?? 'your stylist'}` });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'appointment.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  if (loadError) return <p role="alert" className="card text-sm text-danger">{loadError}</p>;
  if (!services) return <div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>;
  if (!services.length) return <p className="card text-sm text-muted">No services are available yet.</p>;
  const stylist = service?.staff.find((s) => s.id === staffId);

  /* ---------- payment ---------- */
  if (paymentStarted && appointmentId && service && slot) return (
    <div className="card mx-auto max-w-xl">
      <h2 ref={head} tabIndex={-1} className="font-display text-3xl font-semibold outline-none">Pay for your appointment</h2>
      <p className="mt-2 text-sm text-muted">Your appointment has been reserved. Send an M-PESA payment prompt to your phone to complete payment.</p>
      <div className="mt-5 rounded-2xl bg-champagne/50 p-4 text-sm">
        <div className="flex justify-between gap-3"><span className="text-muted">Service</span><strong>{service.name}</strong></div>
        <div className="mt-2 flex justify-between gap-3"><span className="text-muted">Amount</span><strong>{kes(service.price)}</strong></div>
        <div className="mt-2 flex justify-between gap-3"><span className="text-muted">Appointment</span><strong>{fmtDay(date)}, {fmtTime(slot)}</strong></div>
      </div>
      <label className="label mt-5 block" htmlFor="mpesa-phone">M-PESA phone number</label>
      <input id="mpesa-phone" className="field mt-2" type="tel" autoComplete="tel" placeholder="0712 345 678" value={paymentPhone} onChange={(e) => setPaymentPhone(e.target.value)} />
      <button type="button" className="btn mt-4 w-full" disabled={paymentBusy} onClick={startMpesaPayment}>{paymentBusy ? 'Please wait…' : 'Send M-PESA prompt'}</button>
      <button type="button" className="btn-ghost mt-2 w-full" disabled={paymentBusy} onClick={checkPaymentStatus}>I have entered my PIN — check payment</button>
      {paymentMessage && <p role="status" className="mt-3 rounded-xl bg-champagne/50 p-3 text-sm">{paymentMessage}</p>}
      <p className="mt-4 text-center text-xs text-muted">Never share your M-PESA PIN with the salon or anyone else. Bank transfer can be enabled after the salon's bank account details are configured.</p>
    </div>
  );

  /* ---------- confirmation ---------- */
  if (done && service && slot) return (
    <div className="card mx-auto max-w-xl animate-rise text-center">
      <span aria-hidden className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-ok/15 text-ok"><Check size={28} /></span>
      <h2 ref={head} tabIndex={-1} className="font-display text-3xl font-semibold outline-none">You are booked</h2>
      <p className="mt-2 text-sm text-muted">We have saved your appointment. The stylist will confirm it shortly and you will see the update in your notifications.</p>
      <dl className="mx-auto mt-6 max-w-sm space-y-2 rounded-2xl bg-champagne/50 p-4 text-left text-sm">
        <div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd className="font-medium">{service.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Stylist</dt><dd className="font-medium">{stylist?.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">When</dt><dd className="font-medium">{fmtDay(date)}, {fmtTime(slot)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Price</dt><dd className="font-medium">{kes(service.price)}</dd></div>
      </dl>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Link href="/app/customer/appointments" className="btn">View my appointments</Link>
        <button type="button" className="btn-ghost" onClick={downloadIcs}><CalendarPlus size={16} aria-hidden /> Add to calendar</button>
      </div>
    </div>
  );

  return (
    <div>
      {/* progress */}
      <ol className="mb-8 grid grid-cols-4 gap-2" aria-label="Booking steps">
        {STEPS.map((l, i) => (
          <li key={l} aria-current={i === step ? 'step' : undefined} className="min-w-0">
            <div className={`h-1 rounded-full ${i <= step ? 'bg-gold' : 'bg-line'}`} />
            <p className={`mt-2 truncate text-xs ${i === step ? 'font-medium text-fg' : 'text-muted'}`}><span className="hidden sm:inline">{i + 1}. </span>{l}</p>
          </li>
        ))}
      </ol>

      {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft size={16} aria-hidden /> Back</button>}

      {/* 1. service */}
      {step === 0 && (
        <section>
          <h2 ref={head} tabIndex={-1} className="mb-5 font-display text-3xl font-semibold outline-none">Choose a service</h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {services.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => pickService(s)} aria-pressed={service?.id === s.id}
                  className={`card card-hover group flex h-full w-full flex-col overflow-hidden !p-0 text-left ${service?.id === s.id ? '!border-brand ring-2 ring-brand/30' : ''}`}>
                  {s.image && <div className="relative aspect-[16/9] w-full bg-champagne"><Image src={s.image} alt="" fill sizes="(min-width:640px) 45vw, 100vw" className="object-cover" /></div>}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-3"><span className="font-display text-xl font-semibold">{s.name}</span><span className="shrink-0 text-sm font-medium text-brand">{kes(s.price)}</span></div>
                    {s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
                    <p className="mt-auto pt-3 text-xs text-muted">{duration(s.duration_min)}{s.staff.length === 0 && ' · currently unavailable'}</p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 2. stylist */}
      {step === 1 && service && (
        <section>
          <h2 ref={head} tabIndex={-1} className="mb-1 font-display text-3xl font-semibold outline-none">Choose your stylist</h2>
          <p className="mb-5 text-sm text-muted">For {service.name}</p>
          {service.staff.length === 0 ? <p className="card text-sm text-muted">No stylist offers this service right now. Please choose another service.</p> : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {service.staff.map((st) => (
                <li key={st.id}>
                  <button type="button" aria-pressed={staffId === st.id} onClick={() => { setStaffId(st.id); setSlot(''); setStep(2); }}
                    className={`card card-hover flex w-full items-center gap-4 text-left ${staffId === st.id ? '!border-brand ring-2 ring-brand/30' : ''}`}>
                    <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-champagne font-display text-lg text-gold">
                      {st.photo ? <Image src={st.photo} alt="" fill sizes="56px" className="object-cover" /> : initials(st.name ?? '?')}
                    </span>
                    <span className="font-medium">{st.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 3. date and time */}
      {step === 2 && service && staffId && (
        <section>
          <h2 ref={head} tabIndex={-1} className="mb-1 font-display text-3xl font-semibold outline-none">Pick a date and time</h2>
          <p className="mb-5 text-sm text-muted">{service.name} with {stylist?.name} · {duration(service.duration_min)}</p>
          <div className="grid gap-6 md:grid-cols-[minmax(0,22rem)_1fr]">
            <DatePicker value={date} min={today} max={addDays(today, 30)} onChange={setDate} />
            <div>
              <p className="mb-3 font-medium">{fmtDay(date)}</p>
              {slots === null ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-11" />)}</div>
                : slots.length === 0 ? <p className="card text-sm text-muted">No free times on this day. Please try another date.</p>
                : (
                  <div className="space-y-5">
                    {groupSlots(slots).map((g) => (
                      <div key={g.label}>
                        <p className="label">{g.label}</p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {g.slots.map((t) => (
                            <button key={t} type="button" aria-pressed={slot === t} onClick={() => setSlot(t)}
                              className={`min-h-11 rounded-xl border text-sm transition ${slot === t ? 'border-ink bg-ink font-medium text-ink-fg' : 'border-line bg-card hover:border-gold'}`}>{fmtTime(t)}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              <button type="button" className="btn mt-6 w-full sm:w-auto" disabled={!slot} onClick={() => { setError(''); setStep(3); }}>Continue</button>
            </div>
          </div>
        </section>
      )}

      {/* 4. review + your details */}
      {step === 3 && service && staffId && slot && (
        <section className="mx-auto max-w-xl">
          <h2 ref={head} tabIndex={-1} className="mb-5 font-display text-3xl font-semibold outline-none">Review and confirm</h2>
          <div className="card space-y-4">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd className="font-medium">{service.name}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">Stylist</dt><dd className="font-medium">{stylist?.name}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">When</dt><dd className="text-right font-medium">{fmtDay(date)}, {fmtTime(slot)}<br /><span className="text-xs font-normal text-muted">{duration(service.duration_min)}</span></dd></div>
              <div className="flex justify-between gap-4 border-t border-line pt-2"><dt className="text-muted">Price</dt><dd className="font-display text-xl font-semibold text-brand">{kes(service.price)}</dd></div>
            </dl>
            {me && (
              <div className="rounded-2xl bg-champagne/50 p-4 text-sm">
                <p className="label">Your details</p>
                <p className="font-medium">{me.name || 'Your name is not set'}</p><p className="text-muted">{me.email}{me.phone && ` · +${me.phone}`}</p>
                <Link href="/app/customer/profile" className="link text-xs">Update my details</Link>
              </div>
            )}
            <div><label className="label" htmlFor="notes">Anything we should know? (optional)</label>
              <textarea id="notes" className="field !min-h-20" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
            <button type="button" onClick={confirm} disabled={busy} className="btn w-full">{busy ? 'Booking…' : 'Confirm booking'}</button>
            <p className="text-center text-xs text-muted">Pay at the salon. Free cancellation up to {cancelHours} hour{cancelHours === 1 ? '' : 's'} before.</p>
          </div>
        </section>
      )}
    </div>
  );
}
