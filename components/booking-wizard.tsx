'use client';
import { PICK_KEY } from '@/lib/site-const';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CalendarPlus, Check, MapPin, MessageCircle } from 'lucide-react';
import { addDays, fmtDay, fmtTime, nairobiToday } from '@/lib/salon/dates';
import { groupSlots } from '@/lib/salon/calendar';
import { calculateAgeOnDate } from '@/lib/salon/family';
import { duration, initials, kes } from '@/lib/salon/format';
import { makeIcs } from '@/lib/salon/ics';
import { DayStrip } from '@/components/booking/day-strip';
import { Portrait, ServiceArt } from '@/components/booking/art';
import { Celebrate } from '@/components/booking/celebrate';
import { CardSkeleton } from '@/components/ui/skeleton';

type Staff = { id: string; name: string | null; photo?: string | null; rating_avg?:number|null; rating_count?:number; avg_duration_min?:number|null; duration_sample_size?:number };
type Service = { id: string; name: string; description: string | null; duration_min: number; avg_duration_min: number | null; duration_sample_size: number; price: number; image?: string | null; staff: Staff[] };
type Me = { name: string; email: string; phone: string };
type Branch = { id: string; name: string; address: string | null };
type FamilyMember = { id: string; display_name: string; date_of_birth: string | null; relationship: 'child' | 'dependent' | 'other' };
const STEPS = ['Service', 'Stylist', 'Date and time', 'Review'] as const;

export function BookingWizard({ branches, initialBranchId = '', familyMembers = [], cancelHours = 2, depositPercent = 30, paymentHoldMinutes = 10, me, salonName = 'Lilland Salon', address = '' }: { branches: Branch[]; initialBranchId?: string; familyMembers?: FamilyMember[]; cancelHours?: number; depositPercent?: number; paymentHoldMinutes?: number; me?: Me; salonName?: string; address?: string }) {
  const router = useRouter();
  const today = nairobiToday();
  const [step, setStep] = useState(0);
  const [branchId, setBranchId] = useState(initialBranchId);
  const [services, setServices] = useState<Service[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [serviceReload, setServiceReload] = useState(0);
  const [service, setService] = useState<Service | null>(null);
  const [staffId, setStaffId] = useState('');
  const [availableStaffIds, setAvailableStaffIds] = useState<string[]>([]);
  const [staffAvailabilityLoading, setStaffAvailabilityLoading] = useState(false);
  const [date, setDate] = useState(addDays(today, 1));
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slotsError, setSlotsError] = useState('');
  const [slot, setSlot] = useState('');
  const [notes, setNotes] = useState('');
  const [recipientAge, setRecipientAge] = useState('18');
  const [recipientName, setRecipientName] = useState(me?.name ?? '');
  const [familyMemberId, setFamilyMemberId] = useState('');
  const [quotedPrice, setQuotedPrice] = useState<number | null>(null);
  const [priceCategory, setPriceCategory] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [bookingId, setBookingId] = useState('');
  const key = useRef(crypto.randomUUID());
  const head = useRef<HTMLHeadingElement>(null);

  const stylist = service?.staff.find((s) => s.id === staffId);
  const availableStaff = service?.staff.filter((staff) => availableStaffIds.includes(staff.id)) ?? [];
  const selectedBranch = branches.find((branch) => branch.id === branchId);
  const selectedFamilyMember = familyMembers.find((member) => member.id === familyMemberId);
  useEffect(() => {
    if (!familyMemberId || !selectedFamilyMember?.date_of_birth) return;
    const age = calculateAgeOnDate(selectedFamilyMember.date_of_birth, date);
    if (age !== null) setRecipientAge(String(age));
  }, [date, familyMemberId, selectedFamilyMember?.date_of_birth]);
  function changeBranch(nextBranchId: string) {
    setBranchId(nextBranchId); setStep(0); setService(null); setStaffId(''); setSlot(''); setError('');
    setSlots(null); key.current = crypto.randomUUID();
  }
  const branchSelector = (
    <div className="mb-5 max-w-md">
      <label className="label" htmlFor="booking-branch">Selected branch</label>
      <select id="booking-branch" className="field" value={branchId} onChange={(event) => changeBranch(event.target.value)}>
        {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}{branch.address ? ` · ${branch.address}` : ''}</option>)}
      </select>
    </div>
  );



  useEffect(() => {
    if (!branchId) { setServices(null); return; }
    const controller = new AbortController();
    setServices(null);
    setLoadError('');
    fetch(`/api/v1/salon/services?branch=${branchId}`, { signal: controller.signal }).then((r) => r.json()).then((j) => {
      if (j.data) setServices(j.data); else setLoadError(j.error?.message ?? 'Could not load services.');
    }).catch((error) => {
      if (error instanceof Error && error.name === 'AbortError') return;
      setLoadError('Could not load services.');
    });
    return () => controller.abort();
  }, [branchId, serviceReload]);

  // A service picked on the homepage (kept in this tab, so it survives signing in) starts at the stylist step.
  useEffect(() => {
    if (!services || service) return;
    let picked: string | null = null;
    try { picked = sessionStorage.getItem(PICK_KEY); sessionStorage.removeItem(PICK_KEY); } catch {}
    const match = services.find((s) => s.id === picked);
    if (match) { setService(match); setStep(1); }
  }, [services, service]);

  useEffect(() => {
    if (!service || !branchId) { setQuotedPrice(null); setPriceCategory(''); setQuoteError(''); setQuoteLoading(false); return; }
    const age = recipientAge.trim() === '' ? Number.NaN : Number(recipientAge);
    if (!Number.isInteger(age) || age < 0 || age > 120) {
      setQuotedPrice(null); setQuoteError('Enter a valid age between 0 and 120.'); setQuoteLoading(false); return;
    }
    const controller = new AbortController();
    setQuoteLoading(true); setQuoteError(''); setQuotedPrice(null);
    fetch(`/api/v1/salon/pricing/quote?branch=${branchId}&service=${service.id}&age=${age}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error?.message ?? 'Age-based price could not be calculated.');
        if (!controller.signal.aborted) {
          setQuotedPrice(result.data.price);
          setPriceCategory(result.data.categoryLabel);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setQuoteError(error instanceof Error ? error.message : 'Age-based price could not be calculated.');
      })
      .finally(() => { if (!controller.signal.aborted) setQuoteLoading(false); });
    return () => controller.abort();
  }, [service, branchId, recipientAge]);

  const loadSlots = useCallback(async (svc: string, st: string, d: string, signal: AbortSignal) => {
    setSlots(null); setSlot(''); setSlotsError('');
    try {
      const r = await fetch(`/api/v1/salon/slots?branch=${branchId}&service=${svc}&staff=${st}&date=${d}`, { signal });
      const j = await r.json().catch(() => ({}));
      if (signal.aborted) return;
      if (!r.ok) {
        setSlots([]);
        setSlotsError(j.error?.message ?? 'Availability could not be loaded. Please try again.');
        return;
      }
      setSlots(Array.isArray(j.data) ? j.data : []);
    } catch {
      if (signal.aborted) return;
      setSlots([]);
      setSlotsError('A network error prevented availability from loading. Please try again.');
    }
  }, [branchId]);
  useEffect(() => {
    if (!service || !staffId || step !== 2) return;
    const controller = new AbortController();
    loadSlots(service.id, staffId, date, controller.signal);
    return () => controller.abort();
  }, [service, staffId, date, step, loadSlots]);

  // Only offer stylists who have at least one valid slot on the selected day.
  // The slot endpoint enforces branch, working-hours, clock-out, time-off and
  // existing-appointment rules on the server.
  useEffect(() => {
    if (!service || !branchId || step !== 1) return;
    const controller = new AbortController();
    setStaffAvailabilityLoading(true);
    setAvailableStaffIds([]);
    Promise.all(service.staff.map(async (staff) => {
      const params = new URLSearchParams({ branch: branchId, service: service.id, staff: staff.id, date });
      try {
        const response = await fetch('/api/v1/salon/slots?' + params.toString(), { signal: controller.signal, cache: 'no-store' });
        const result = await response.json().catch(() => ({}));
        return response.ok && Array.isArray(result.data) && result.data.length > 0 ? staff.id : null;
      } catch {
        return null;
      }
    })).then((ids) => {
      if (!controller.signal.aborted) setAvailableStaffIds(ids.filter((id): id is string => !!id));
    }).finally(() => {
      if (!controller.signal.aborted) setStaffAvailabilityLoading(false);
    });
    return () => controller.abort();
  }, [service, branchId, date, step]);
  // move focus to the step heading so keyboard and screen-reader users land in the right place
  useEffect(() => { head.current?.focus(); }, [step, done]);

  function pickService(s: Service) {
    setService(s); setSlot(''); setError(''); key.current = crypto.randomUUID();
    setStaffId(''); setAvailableStaffIds([]); setStep(1);
  }

  async function confirm() {
    if (!service || !staffId || !slot || quotedPrice === null || quoteLoading || quoteError) return;
    if ((recipientName.trim() || me?.name?.trim() || 'Customer').length < 2) { setError('Enter the name of the person receiving the service.'); return; }
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/v1/salon/appointments', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify({ branchId, serviceId: service.id, staffId, startsAt: slot, recipientAge: Number(recipientAge), recipientName: recipientName.trim() || me?.name?.trim() || 'Customer', notes: notes.trim() || undefined })
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setBookingId(typeof j.data?.id === 'string' ? j.data.id : ''); setDone(true); router.refresh(); return; }
      setError(j.error?.message ?? 'Could not book. Please try again.');
      if (r.status === 409) { key.current = crypto.randomUUID(); setStep(2); }
    } catch {
      setError('A network error prevented the booking from being submitted. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function downloadIcs() {
    if (!service || !slot) return;
    const ics = makeIcs({ uid: key.current, title: service.name + ' at ' + salonName, startIso: slot, durationMin: service.duration_min, location: selectedBranch?.address || address || undefined, description: 'With ' + (stylist?.name ?? 'your stylist') });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'lilland-salon-appointment.ics'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function googleCalendarHref() {
    if (!service || !slot) return '#';
    const start = new Date(slot);
    const end = new Date(start.getTime() + service.duration_min * 60_000);
    const stamp = (value: Date) => value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: service.name + ' at ' + salonName,
      dates: stamp(start) + '/' + stamp(end),
      details: 'Appointment with ' + (stylist?.name ?? 'your stylist'),
      location: selectedBranch?.address || address || ''
    });
    return 'https://calendar.google.com/calendar/render?' + params.toString();
  }

  if (!branches.length) return <p role="alert" className="card text-sm text-danger">No active branches are available. Please contact the salon.</p>;
  if (loadError) return <div>{branchSelector}<div role="alert" className="card space-y-3 border border-danger/30 bg-danger/5 text-sm"><p className="text-danger">{loadError}</p><button type="button" className="btn-ghost" onClick={() => { setServices(null); setLoadError(''); setServiceReload((value) => value + 1); }}>Retry loading services</button></div></div>;
  if (branchId && !services) return <div>{branchSelector}<div className="space-y-3"><CardSkeleton /><CardSkeleton /></div></div>;
  if (!branchId) return (
    <section className="card max-w-xl">
      <h2 className="font-display text-2xl font-semibold">Choose a branch</h2>
      <p className="mt-1 text-sm text-muted">Select where you want your appointment. Services, stylists and available times depend on the branch.</p>
      <label className="label mt-4" htmlFor="booking-branch">Branch</label>
      <select id="booking-branch" className="field" value={branchId} onChange={(event) => setBranchId(event.target.value)}>
        <option value="">Select a branch</option>
        {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}{branch.address ? ` · ${branch.address}` : ''}</option>)}
      </select>
    </section>
  );
  if (!services) return <div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>;
  if (!services.length) return <div>{branchSelector}<p className="card text-sm text-muted">No services are available at this branch yet. Choose another branch to continue.</p></div>;


  /* ---------- confirmation ---------- */
  if (done && service && slot) return (
    <div className="card mx-auto max-w-xl animate-rise text-center">
      <Celebrate />
      <h2 ref={head} tabIndex={-1} className="font-display text-3xl font-semibold outline-none">Booking received</h2>
      <p className="mt-2 text-sm text-muted">Your booking is pending. Complete the {depositPercent}% deposit within {paymentHoldMinutes} minutes from My appointments to secure your appointment. The remaining balance is payable at the salon.</p>
      <p className="mt-3 inline-flex rounded-full bg-champagne px-4 py-2 text-sm font-semibold">Booking reference: {bookingId ? `#${bookingId.slice(0, 8).toUpperCase()}` : 'Saved'}</p>
      <dl className="mx-auto mt-6 max-w-sm space-y-2 rounded-2xl bg-champagne/50 p-4 text-left text-sm">
        <div className="flex justify-between gap-4"><dt className="text-muted">Branch</dt><dd className="font-medium">{selectedBranch?.name ?? 'Selected branch'}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd className="font-medium">{service.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Stylist</dt><dd className="font-medium">{stylist?.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">When</dt><dd className="text-right font-medium">{fmtDay(date)}, {fmtTime(slot)}<br/><span className="text-xs font-normal text-muted">Expected finish {fmtTime(new Date(new Date(slot).getTime()+service.duration_min*60000).toISOString())}</span></dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Price</dt><dd className="font-medium">{quotedPrice === null ? '—' : kes(quotedPrice)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Recipient</dt><dd className="font-medium">{recipientName || me?.name || 'Customer'} · Age {recipientAge} · {priceCategory}</dd></div>
      </dl>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Link href="/app/customer/appointments" className="btn">Pay deposit / view appointment</Link>
        <button type="button" className="btn-ghost" onClick={downloadIcs}><CalendarPlus size={16} aria-hidden /> Download calendar file</button>
        <a className="btn-ghost" href={googleCalendarHref()} target="_blank" rel="noopener noreferrer"><CalendarPlus size={16} aria-hidden /> Google Calendar</a>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {(selectedBranch?.address || address) && <a className="btn-ghost" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(selectedBranch?.address || address)} target="_blank" rel="noopener noreferrer"><MapPin size={16} aria-hidden /> Directions</a>}
        <a className="btn-ghost" href={'https://wa.me/?text=' + encodeURIComponent(`${service.name} at ${salonName}, ${fmtDay(date)} at ${fmtTime(slot)}`)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden /> Share on WhatsApp</a>
      </div>
    </div>
  );

  return (
    <div>
      {branchSelector}
      {/* progress */}
      <ol className="relative mb-8 grid grid-cols-4" aria-label="Booking steps">
        <span aria-hidden className="absolute left-[12.5%] right-[12.5%] top-5 h-0.5 bg-line"><span className="block h-full origin-left bg-brand transition-transform duration-700" style={{ transform: `scaleX(${step / 3})` }} /></span>
        {STEPS.map((l, i) => (
          <li key={l} aria-current={i === step ? 'step' : undefined} className="relative flex min-w-0 flex-col items-center">
            <span aria-hidden className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-semibold transition duration-500 ${i < step ? 'border-brand bg-brand text-brand-fg' : i === step ? 'scale-110 border-brand bg-card text-brand shadow-lifted' : 'border-line bg-card text-muted'}`}>{i < step ? <Check size={16} /> : i + 1}</span>
            <p className={`mt-2 max-w-full truncate text-xs ${i === step ? 'font-medium text-fg' : 'text-muted'}`}>{l}</p>
          </li>
        ))}
      </ol>

      {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft size={16} aria-hidden /> Back</button>}

      <div key={step} className="step-in">
      {/* 1. service */}
      {step === 0 && (
        <section>
          <h2 ref={head} tabIndex={-1} className="mb-5 font-display text-3xl font-semibold outline-none">Choose a service</h2>
          <div className="mb-5 max-w-xs">
            {familyMembers.length > 0 && <>
              <label className="label" htmlFor="family-member">Who is this appointment for?</label>
              <select id="family-member" className="field mb-3" value={familyMemberId} onChange={(event) => {
                const id = event.target.value;
                const member = familyMembers.find((item) => item.id === id);
                setFamilyMemberId(id);
                if (member) { setRecipientName(member.display_name); if (!member.date_of_birth) setRecipientAge(''); } else { setRecipientName(me?.name ?? ''); setRecipientAge('18'); }
              }}>
                <option value="">Myself / enter someone else</option>
                {familyMembers.map((member) => <option key={member.id} value={member.id}>{member.display_name} · {member.relationship === "child" ? "Child" : member.relationship === "dependent" ? "Dependent" : "Other"}</option>)}
              </select>
            </>}
            <label className="label" htmlFor="recipient-age">Age of the person receiving the service</label>
            <input id="recipient-age" className="field" type="number" min="0" max="120" step="1" value={recipientAge} readOnly={!!selectedFamilyMember?.date_of_birth} onChange={(event) => setRecipientAge(event.target.value)} />
            <p className="mt-1 text-xs text-muted">The salon's configured age category determines the price.</p>
            <label className="label mt-3" htmlFor="recipient-name">Name of the person receiving the service</label>
            <input id="recipient-name" className="field" value={recipientName} readOnly={!!selectedFamilyMember} onChange={(event) => setRecipientName(event.target.value)} maxLength={80} required />
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {services.map((s, index) => (
              <li key={s.id} className="animate-rise" style={{ animationDelay: `${Math.min(index, 8) * 80}ms` }}>
                <button type="button" onClick={() => pickService(s)} aria-pressed={service?.id === s.id}
                  className={`card card-hover group flex h-full w-full flex-col overflow-hidden !p-0 text-left ${service?.id === s.id ? '!border-brand ring-2 ring-brand/30' : ''}`}>
                  <ServiceArt src={s.image} index={index} />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-3"><span className="font-display text-xl font-semibold">{s.name}</span><span className="shrink-0 text-xs font-medium text-brand">Age-based price</span></div>
                    {s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
                    <p className="mt-auto pt-3 text-xs text-muted">Standard booking time: {duration(s.duration_min)}{s.avg_duration_min!==null&&s.duration_sample_size>=3?` · Recent average: ${duration(s.avg_duration_min)} (n=${s.duration_sample_size})`:''}{s.staff.length === 0 && ' · currently unavailable'}</p>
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
          {service.staff.length === 0 ? <div className="card space-y-3"><p className="text-sm text-muted">No active stylist is currently listed for this service at the selected branch. You can join the waitlist and receive an in-app offer when a suitable opening becomes available.</p><Link href="/app/customer/waitlist" className="btn-ghost inline-flex">Join the service waitlist</Link></div> : staffAvailabilityLoading ? <p className="card text-sm text-muted">Checking which stylists have availability on {fmtDay(date)}…</p> : availableStaff.length === 0 ? <div className="card space-y-3"><p className="text-sm text-muted">No qualified stylist has an available time on {fmtDay(date)}. Choose another date or join the waitlist.</p><Link href="/app/customer/waitlist" className="btn-ghost inline-flex">Join the service waitlist</Link></div> : (
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {availableStaff.map((st, index) => (
                <li key={st.id} className="animate-rise" style={{ animationDelay: `${index * 100}ms` }}>
                  <button type="button" aria-pressed={staffId === st.id} onClick={() => { setStaffId(st.id); setSlot(''); setStep(2); }}
                    className={`card card-hover group flex h-full w-full flex-col gap-3 !p-3 text-center ${staffId === st.id ? '!border-brand ring-2 ring-brand/30' : ''}`}>
                    <Portrait src={st.photo} name={st.name ?? '?'} />
                    <span className="min-w-0"><span className="block font-medium">{st.name}</span><span className="mt-1 block text-xs text-muted">{(st.rating_count??0)>=3?`★ ${st.rating_avg?.toFixed(2)} / 5 · ${st.rating_count} verified reviews`:'Limited verified review sample'}{st.avg_duration_min!==null&&st.avg_duration_min!==undefined&&(st.duration_sample_size??0)>=3?` · Typical ${duration(st.avg_duration_min)} for this service`:''}</span>{(st.rating_count??0)>=3&&<span className="mt-1 inline-block text-[10px] font-medium text-brand">Recommended from verified reviews</span>}</span>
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
          <p className="mb-2 text-sm text-muted">{service.name} with {stylist?.name} · {duration(service.duration_min)}</p>
          <p className="mb-5 text-sm font-medium">{quoteLoading ? 'Calculating age-based price…' : quoteError ? quoteError : quotedPrice !== null ? `${priceCategory} price: ${kes(quotedPrice)} for age ${recipientAge}` : 'Age-based price is not available.'}</p>
          <div className="grid min-w-0 grid-cols-1 gap-6">
            <DayStrip value={date} min={today} max={addDays(today, 30)} onChange={setDate} />
            <div>
              <p className="mb-3 font-medium">{fmtDay(date)}</p>
              {slots === null ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-11" />)}</div>
                 : slotsError ? <div role="alert" className="card space-y-3 border border-danger/30 bg-danger/5 text-sm"><p className="text-danger">{slotsError}</p><button type="button" className="btn-ghost" onClick={() => { void loadSlots(service.id, staffId, date, new AbortController().signal); }}>Retry availability</button></div>
                : slots.length === 0 ? <p className="card text-sm text-muted">No free times on this day. Please try another date.</p>
                : (
                  <div key={date} className="space-y-5">
                    {groupSlots(slots).map((g) => (
                      <div key={g.label}>
                        <p className="label">{g.label}</p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {g.slots.map((t, n) => (
                            <button key={t} type="button" aria-pressed={slot === t} onClick={() => setSlot(t)} style={{ animationDelay: `${Math.min(n, 12) * 35}ms` }}
                              className={`animate-pop min-h-11 rounded-xl border text-sm transition hover:-translate-y-0.5 ${slot === t ? 'border-ink bg-ink font-medium text-ink-fg' : 'border-line bg-card hover:border-gold'}`}>{fmtTime(t)}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              {slot&&<p className="mt-3 rounded-xl bg-champagne/60 p-3 text-sm">Expected finish: <strong>{fmtTime(new Date(new Date(slot).getTime()+service.duration_min*60000).toISOString())}</strong> based on the standard booking duration. {service.avg_duration_min!==null&&service.duration_sample_size>=3&&<span className="block text-xs text-muted">Recent actual average for this service: {duration(service.avg_duration_min)} from {service.duration_sample_size} completed appointments.</span>}</p>}
              <button type="button" className="btn mt-6 w-full sm:w-auto" disabled={!slot || quoteLoading || quotedPrice === null || !!quoteError} onClick={() => { setError(''); setStep(3); }}>Continue</button>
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
              <div className="flex justify-between gap-4"><dt className="text-muted">Branch</dt><dd className="font-medium">{selectedBranch?.name ?? 'Selected branch'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd className="font-medium">{service.name}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">Stylist</dt><dd className="font-medium">{stylist?.name}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">When</dt><dd className="text-right font-medium">{fmtDay(date)}, {fmtTime(slot)}<br/><span className="text-xs font-normal text-muted">Expected finish {fmtTime(new Date(new Date(slot).getTime()+service.duration_min*60000).toISOString())} · {duration(service.duration_min)}</span></dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">Recipient</dt><dd className="font-medium">{recipientName || me?.name || 'Customer'} · Age {recipientAge} · {priceCategory}</dd></div>
              <div className="flex justify-between gap-4 border-t border-line pt-2"><dt className="text-muted">Price</dt><dd className="font-display text-xl font-semibold text-brand">{quotedPrice === null ? '—' : kes(quotedPrice)}</dd></div>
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
            {quoteError && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{quoteError}</p>}
            {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
            <button type="button" onClick={confirm} disabled={busy || quoteLoading || quotedPrice === null || !!quoteError} className="btn w-full">{busy ? 'Booking…' : 'Confirm booking'}</button>
            <p className="text-center text-xs text-muted">A {depositPercent}% deposit is required within {paymentHoldMinutes} minutes to hold this time. Free cancellation is available up to {cancelHours} hour{cancelHours === 1 ? '' : 's'} before.</p>
          </div>
        </section>
      )}
      </div>

      {service && step > 0 && step < 3 && (
        <aside aria-label="Your selection" className="animate-rise sticky bottom-3 z-20 mt-6 flex items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 px-4 py-3 shadow-lifted backdrop-blur">
          <p className="min-w-0 text-sm"><span className="block truncate font-medium">{service.name}{stylist ? ` with ${stylist.name}` : ''}</span><span className="text-muted">{slot ? `${fmtDay(date)}, ${fmtTime(slot)}` : duration(service.duration_min)}</span></p>
          <p key={quotedPrice ?? 'none'} className="animate-pop shrink-0 font-display text-xl font-semibold text-brand">{quotedPrice === null ? '' : kes(quotedPrice)}</p>
        </aside>
      )}
    </div>
  );
}
