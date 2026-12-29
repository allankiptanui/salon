'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock3, MapPin, Scissors, ShieldCheck, UserRound, Phone, Mail } from 'lucide-react';
import { DatePicker } from '@/components/ui/date-picker';
import { addDays, fmtDay, fmtTime, nairobiToday } from '@/lib/salon/dates';
import { groupSlots } from '@/lib/salon/calendar';
import { duration, kes } from '@/lib/salon/format';

type Staff = { id: string; name: string; photo: string | null; branchId: string | null };
type Service = { id: string; name: string; description: string | null; duration_min: number; price: number; image: string | null; branch_id: string | null; staff: Staff[] };
type Branch = { id: string; name: string; address: string | null; is_primary: boolean };
type Catalog = { branches: Branch[]; services: Service[]; settings: { salonName: string; cancelHours: number; depositPercent: number; paymentHoldMinutes: number } };
type PolicyVersion = { id: string; policy_key: string; version: number; title: string; content: string; effective_from: string; published_at: string | null };

const steps = ['Service', 'Stylist', 'Date and time', 'Review'];

export function GuestBookingWizard({ salonSlug }: { salonSlug?: string }) {
  const router = useRouter();
  const submitting = useRef(false);
  const withSalon = (path: string) => salonSlug ? path + (path.includes('?') ? '&' : '?') + 'salon=' + encodeURIComponent(salonSlug) : path;
  const today = nairobiToday();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [policyVersions, setPolicyVersions] = useState<PolicyVersion[]>([]);
  const [policyLoading, setPolicyLoading] = useState(true);
  const [policyLoadError, setPolicyLoadError] = useState('');
  const [acceptedPolicyIds, setAcceptedPolicyIds] = useState<string[]>([]);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [branchId, setBranchId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [date, setDate] = useState(addDays(today, 1));
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState('');
  const [age, setAge] = useState('18');
  const [recipientName, setRecipientName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [categoryLabel, setCategoryLabel] = useState('');
  const [priceError, setPriceError] = useState('');
  const [availabilityError, setAvailabilityError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [bookingId, setBookingId] = useState('');
  const [refreshAvailability, setRefreshAvailability] = useState(0);
  const [key, setKey] = useState(() => crypto.randomUUID());

  const branch = catalog?.branches.find((item) => item.id === branchId);
  const service = catalog?.services.find((item) => item.id === serviceId);
  const staff = useMemo(() => service?.staff.filter((item) => item.branchId === branchId) ?? [], [service, branchId]);
  const stylist = staff.find((item) => item.id === staffId);
  const bookingPolicy = policyVersions.find((item) => item.policy_key === 'booking');
  const cancellationPolicy = policyVersions.find((item) => item.policy_key === 'cancellations_refunds');
  const marketingPolicy = policyVersions.find((item) => item.policy_key === 'marketing_consent');
  const requiredPolicies = [bookingPolicy, cancellationPolicy].filter((item): item is PolicyVersion => Boolean(item));
  const policiesReady = Boolean(bookingPolicy && cancellationPolicy && !policyLoading && !policyLoadError);
  const policiesAccepted = policiesReady && requiredPolicies.every((item) => acceptedPolicyIds.includes(item.id));
  const activeStep = !service ? 0 : !stylist ? 1 : !slot ? 2 : 3;

  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/guest-booking/status', { cache: 'no-store' })
      .then(async (response) => { const json = await response.json(); if (!response.ok) throw new Error(json.error?.message || 'Could not check saved booking.'); return json.data; })
      .then((data) => { if (active && data.required) router.replace('/signup?guestBooking=1' + (salonSlug ? '&salon=' + encodeURIComponent(salonSlug) : '')); })
      .catch(() => { if (active) setError('We could not check whether you have a saved booking. Refresh before booking again.'); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch(withSalon('/api/v1/public/booking/policies'), { cache: 'no-store' })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error?.message || 'Could not load current salon policies.');
        return json.data;
      })
      .then((data) => { if (active) setPolicyVersions([...(data.required ?? []), ...(data.marketing ? [data.marketing] : [])]); })
      .catch((reason) => { if (active) setPolicyLoadError(reason instanceof Error ? reason.message : 'Could not load current salon policies.'); })
      .finally(() => { if (active) setPolicyLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(withSalon('/api/v1/public/booking/catalog'), { cache: 'no-store' })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error?.message || 'Could not load booking details.');
        return json.data as Catalog;
      })
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        const primary = data.branches.find((item) => item.is_primary) || data.branches[0];
        if (primary) setBranchId(primary.id);
      })
      .catch((reason) => { if (active) setLoadError(reason instanceof Error ? reason.message : 'Could not load booking details.'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setPrice(null);
    setCategoryLabel('');
    setPriceError('');
    if (!branchId || !serviceId || !age.trim() || !Number.isInteger(Number(age)) || Number(age) < 0 || Number(age) > 120) return;
    fetch('/api/v1/public/booking/quote?' + new URLSearchParams({ branch: branchId, service: serviceId, age, ...(salonSlug ? { salon: salonSlug } : {}) }), { cache: 'no-store' })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error?.message || 'Price unavailable.');
        return json.data;
      })
      .then((quote) => { if (active) { setPrice(quote.price); setCategoryLabel(quote.categoryLabel); } })
      .catch((reason) => { if (active) { setPrice(null); setPriceError(reason instanceof Error ? reason.message : 'Price unavailable.'); } });
    return () => { active = false; };
  }, [branchId, serviceId, age]);

  useEffect(() => {
    let active = true;
    if (!branchId || !serviceId || !staffId) {
      setSlots(null);
      setSlot('');
      setAvailabilityError('');
      return;
    }
    const params = new URLSearchParams({ branch: branchId, service: serviceId, staff: staffId, date, ...(salonSlug ? { salon: salonSlug } : {}) });
    setSlots(null);
    setAvailabilityError('');
    fetch('/api/v1/public/booking/slots?' + params, { cache: 'no-store' })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error?.message || 'Availability unavailable.');
        return json.data as string[];
      })
      .then((available) => { if (active) { setSlots(available); if (!available.includes(slot)) setSlot(''); } })
      .catch((reason) => { if (active) { setSlots([]); setAvailabilityError(reason instanceof Error ? reason.message : 'Availability unavailable.'); } });
    return () => { active = false; };
  }, [branchId, serviceId, staffId, date, refreshAvailability]);

  function changeBranch(next: string) {
    setBranchId(next);
    setServiceId('');
    setStaffId('');
    setSlot('');
    setSlots(null);
    setError('');
    setKey(crypto.randomUUID());
  }

  function changeService(next: string) {
    setServiceId(next);
    setStaffId('');
    setSlot('');
    setSlots(null);
    setError('');
  }

  function changeStylist(next: string) {
    setStaffId(next);
    setSlot('');
    setError('');
  }

  async function confirm() {
    if (submitting.current || busy || !service || !stylist || !slot || price === null) return;
    if (recipientName.trim().length < 2 || fullName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter your name, a valid email address and the service recipient name.');
      return;
    }
    if (!policiesReady) {
      setError('Online booking is unavailable until the salon publishes its booking and cancellation terms. Please contact reception.');
      return;
    }
    if (!policiesAccepted) {
      setError('Please read and accept the current booking and cancellation terms to continue.');
      return;
    }
    if (marketingConsent && !marketingPolicy) {
      setError('The optional marketing notice is not available. Leave marketing consent unchecked and try again.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/public/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({
          ...(salonSlug ? { salonSlug } : {}),
          branchId, serviceId, staffId, startsAt: slot,
          fullName: fullName.trim(), email: email.trim(), phone: phone.trim(),
          recipientAge: Number(age), recipientName: recipientName.trim(), notes: notes.trim(),
          acceptedPolicyVersionIds: requiredPolicies.map((item) => item.id),
          marketingConsent, marketingPolicyVersionId: marketingConsent ? marketingPolicy?.id ?? null : null
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(result.error?.message || 'Booking could not be created.');
        if (response.status === 409) {
          setSlot('');
          setKey(crypto.randomUUID());
          setRefreshAvailability((value) => value + 1);
        }
        return;
      }
      setBookingId(result.data.id);
      setDone(true);
      router.replace('/signup?guestBooking=1');
    } catch {
      setError('Network error. Your booking was not confirmed; retry using the same form.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const inputClass = 'w-full rounded-xl border border-[#ded3bd] bg-white px-3 py-2.5 text-sm text-[#26362a] outline-none transition placeholder:text-[#aaa392] focus:border-[#b58a2c] focus:ring-2 focus:ring-[#b58a2c]/20';

  if (loadError) return (
    <div className="rounded-2xl border border-red-200 bg-white p-5 text-sm text-red-800" role="alert">
      {loadError}<button className="ml-3 underline" onClick={() => location.reload()}>Try again</button>
    </div>
  );
  if (!catalog) return <div className="rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-6 text-sm text-[#777568]">Loading services and appointment times…</div>;
  if (!catalog.branches.length) return <div className="rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-6 text-sm">Online booking is unavailable because there are no active branches.</div>;

  if (done && service && slot) return (
    <section className="mx-auto max-w-2xl rounded-[1.7rem] border border-[#e7decd] bg-[#fffdf8] p-7 text-center shadow-[0_12px_36px_rgba(48,39,20,.1)] sm:p-10">
      <CheckCircle2 className="mx-auto h-12 w-12 text-[#0b642f]" aria-hidden />
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-[.22em] text-[#af7919]">Appointment saved</p>
      <h2 className="mt-2 font-display text-3xl font-semibold text-[#123b26]">Booking received</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#69685f]">Your appointment is saved as pending. Create your customer account and verify your email to claim and manage this booking.</p>
      <p className="mt-5 inline-flex rounded-full bg-[#f3e7cf] px-4 py-2 text-sm font-bold text-[#3f3b2c]">Reference #{bookingId.slice(0, 8).toUpperCase()}</p>
      <dl className="mx-auto mt-5 max-w-md space-y-2 rounded-xl bg-[#f8f3e9] p-4 text-left text-sm">
        <div className="flex justify-between gap-4"><dt className="text-[#777568]">Branch</dt><dd className="font-medium">{branch?.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-[#777568]">Service</dt><dd className="font-medium">{service.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-[#777568]">Stylist</dt><dd className="font-medium">{stylist?.name}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-[#777568]">When</dt><dd className="font-medium">{fmtDay(date)}, {fmtTime(slot)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-[#777568]">Price</dt><dd className="font-semibold text-[#07502a]">{kes(price ?? 0)} · {categoryLabel}</dd></div>
      </dl>
      <p className="mt-4 rounded-xl border border-[#e7decd] p-4 text-sm text-[#69685f]">We will send an email verification link to <b>{email}</b>. Verify that address to attach this booking to your account.</p>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Link className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#07502a] px-6 text-sm font-semibold text-white" href="/signup?next=%2Fapp%2Fcustomer%2Fappointments">Create account and claim booking</Link>
        <Link className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#b9a77f] px-6 text-sm font-semibold text-[#24392a]" href="/login?next=%2Fapp%2Fcustomer%2Fappointments">Already have an account? Sign in</Link>
      </div>
    </section>
  );

  return (
    <section className="overflow-hidden rounded-[1.5rem] border border-[#e7decd] bg-[#fffdf8] shadow-[0_10px_34px_rgba(54,45,27,.1)]">
      <div className="flex flex-col gap-3 border-b border-[#e9dfcd] bg-[#fcf8ef] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#ae7718]">Appointment details</p>
          <p className="mt-1 font-display text-xl font-semibold text-[#183723]">Your beauty experience starts here</p>
        </div>
        <div className="w-full sm:max-w-[19rem]">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#716e61]" htmlFor="guest-branch"><MapPin size={12} className="mr-1 inline text-[#bd891d]"/> Salon Branch</label>
          <select id="guest-branch" className={inputClass} value={branchId} onChange={(event) => changeBranch(event.target.value)}>
            {catalog.branches.map((item) => <option key={item.id} value={item.id}>{item.name}{item.address ? ' · ' + item.address : ''}</option>)}
          </select>
        </div>
      </div>

      <div className="px-5 py-5 sm:px-7">
        <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Booking steps">
          {steps.map((name, index) => (
            <li key={name} aria-current={activeStep === index ? 'step' : undefined} className="min-w-0">
              <div className="flex items-center">
                <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold ' + (activeStep > index ? 'border-[#0d552b] bg-[#0d552b] text-white' : activeStep === index ? 'border-[#c8942d] bg-[#c8942d] text-white shadow-[0_0_0_4px_rgba(200,148,45,.12)]' : 'border-[#d8cbb3] bg-[#fbf7ee] text-[#7b7668]')}>
                  {activeStep > index ? <CheckCircle2 size={16}/> : index === 0 ? <Scissors size={14}/> : index === 1 ? <UserRound size={14}/> : index === 2 ? <CalendarDays size={14}/> : index + 1}
                </span>
                {index < steps.length - 1 && <span className={'ml-2 h-px flex-1 ' + (activeStep > index ? 'bg-[#0d552b]' : 'bg-[#e5d9c3]')}/>}
              </div>
              <p className={'mt-2 truncate text-[10px] font-semibold sm:text-xs ' + (activeStep === index ? 'text-[#183723]' : 'text-[#807b6d]')}>{index + 1}. {name}</p>
            </li>
          ))}
        </ol>

        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#28382c]" htmlFor="guest-service">1. Select a Service</label>
            <select id="guest-service" className={inputClass} value={serviceId} onChange={(event) => changeService(event.target.value)}>
              <option value="">Choose a service</option>
              {catalog.services.filter((item) => !item.branch_id || item.branch_id === branchId).map((item) => <option key={item.id} value={item.id}>{item.name} — {kes(item.price)}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#28382c]" htmlFor="guest-stylist">2. Select a Stylist</label>
            <select id="guest-stylist" className={inputClass + ' disabled:bg-[#f6f1e7] disabled:text-[#999486]'} value={staffId} disabled={!service || !staff.length} onChange={(event) => changeStylist(event.target.value)}>
              <option value="">{service ? 'Choose a stylist' : 'Select a service first'}</option>
              {staff.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
        </div>

        {service && (
          <div className="mb-5 flex items-center gap-3 rounded-xl border border-[#e8ddc9] bg-[#f8f1e5] p-3">
            <div className="relative h-[4.6rem] w-[5.4rem] shrink-0 overflow-hidden rounded-lg bg-[#eee3d0]">
              {service.image ? <Image src={service.image} alt={service.name} fill sizes="90px" className="object-cover"/> : <div className="flex h-full items-center justify-center text-[#b78a2c]"><Scissors size={25}/></div>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-semibold text-[#203725]">{service.name}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-[#716d61]">{service.description || 'Thoughtful care from the Lilland team.'}</p>
              <p className="mt-1 text-[11px] text-[#5f5e52]"><Clock3 size={12} className="mr-1 inline"/>{duration(service.duration_min)}</p>
            </div>
            <div className="text-right"><p className="text-[10px] uppercase tracking-wide text-[#777568]">Your price</p><p className="font-bold text-[#07502a]">{price === null ? '—' : kes(price)}</p>{categoryLabel && <p className="text-[9px] text-[#777568]">{categoryLabel}</p>}</div>
          </div>
        )}

        <div className="mb-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div><h2 className="font-display text-xl font-semibold text-[#193823]">3. Choose a date and time</h2><p className="mt-0.5 text-xs text-[#777568]">{stylist ? 'With ' + stylist.name : 'Select a stylist to view live availability.'}</p></div>
            <span className="hidden rounded-full bg-[#f4e9d3] px-3 py-1 text-[10px] font-semibold text-[#85631d] sm:inline">Live availability</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <DatePicker value={date} min={today} max={addDays(today, 30)} onChange={(next) => { setDate(next); setSlot(''); }}/>
            <div className="min-w-0 rounded-xl border border-[#e4d9c5] bg-white p-3">
              <div className="mb-3 flex items-center justify-between gap-2"><p className="text-xs font-semibold text-[#26372a]">Available Slots</p><p className="text-[10px] text-[#777568]">{fmtDay(date)}</p></div>
              {!serviceId || !staffId ? (
                <p className="rounded-lg bg-[#f8f3e9] p-4 text-xs leading-5 text-[#777568]">Choose a service and stylist to see available appointment times.</p>
              ) : slots === null ? (
                <p className="rounded-lg bg-[#f8f3e9] p-4 text-xs text-[#777568]"><Clock3 size={14} className="mr-1 inline"/> Checking available times…</p>
              ) : availabilityError ? (
                <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-800">We could not load the available times. {availabilityError}</p>
              ) : slots.length === 0 ? (
                <p className="rounded-lg bg-[#f8f3e9] p-4 text-xs leading-5 text-[#777568]">No times are available for this stylist on this date. Please choose another date or stylist.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {groupSlots(slots).flatMap((group) => group.slots).map((time) => (
                    <button key={time} type="button" aria-pressed={slot === time} onClick={() => setSlot(time)} className={'min-h-10 rounded-full border px-2 text-xs font-semibold transition ' + (slot === time ? 'border-[#07502a] bg-[#07502a] text-white shadow-sm' : 'border-[#e1d5c1] bg-[#fffdf8] text-[#344237] hover:border-[#b88a29] hover:bg-[#faf2e3]')}>{fmtTime(time)}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mb-5">
          <h2 className="mb-3 font-display text-xl font-semibold text-[#193823]">4. Your details</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><label className="mb-1 block text-[10px] font-semibold text-[#686658]" htmlFor="guest-recipient">Recipient name</label><input id="guest-recipient" className={inputClass} maxLength={80} value={recipientName} onChange={(event) => setRecipientName(event.target.value)} placeholder="Name for the appointment"/></div>
            <div><label className="mb-1 block text-[10px] font-semibold text-[#686658]" htmlFor="guest-age">Recipient age</label><input id="guest-age" className={inputClass} type="number" min="0" max="120" value={age} onChange={(event) => setAge(event.target.value)}/></div>
            <div><label className="mb-1 block text-[10px] font-semibold text-[#686658]" htmlFor="guest-name">Your full name</label><input id="guest-name" className={inputClass} autoComplete="name" maxLength={80} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your full name"/></div>
            <div><label className="mb-1 block text-[10px] font-semibold text-[#686658]" htmlFor="guest-phone">Phone number</label><input id="guest-phone" className={inputClass} type="tel" autoComplete="tel" maxLength={24} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+254 7xx xxx xxx"/></div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div><label className="mb-1 block text-[10px] font-semibold text-[#686658]" htmlFor="guest-email">Email address (for your account)</label><input id="guest-email" className={inputClass} type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/></div>
            <div><label className="mb-1 block text-[10px] font-semibold text-[#686658]" htmlFor="guest-notes">Notes (optional)</label><input id="guest-notes" className={inputClass} maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Anything we should know?"/></div>
          </div>
        </div>

        <section className="mb-5 rounded-xl border border-[#e5dac7] bg-[#fbf7ef] p-3" aria-labelledby="booking-consent-heading">
          <h3 id="booking-consent-heading" className="text-xs font-semibold text-[#29392d]">Booking terms and privacy</h3>
          {policyLoading ? <p className="mt-2 text-[11px] text-[#777568]">Loading the salon’s current terms…</p> : policyLoadError ? <p role="alert" className="mt-2 text-xs text-red-700">{policyLoadError}</p> : !policiesReady ? <p role="alert" className="mt-2 text-xs text-red-700">Online booking is not ready yet. The salon must publish its booking and cancellation terms before customers can confirm.</p> : (
            <>
              <p className="mt-1 text-[10px] text-[#777568]">Please accept both current policies. Your acceptance is securely recorded with this booking.</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {requiredPolicies.map((policy) => (
                  <div key={policy.id} className="rounded-lg border border-[#e5dac7] bg-white p-2.5">
                    <label className="flex items-start gap-2 text-[11px] text-[#424a40]">
                      <input type="checkbox" className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#07502a]" checked={acceptedPolicyIds.includes(policy.id)} onChange={(event) => setAcceptedPolicyIds((current) => event.target.checked ? [...current.filter((id) => id !== policy.id), policy.id] : current.filter((id) => id !== policy.id))}/>
                      <span><b>{policy.title}</b><span className="block text-[10px] text-[#777568]">Version {policy.version} · Effective {new Date(policy.effective_from).toLocaleDateString('en-KE')}</span></span>
                    </label>
                    <details className="mt-1.5 text-[10px]"><summary className="cursor-pointer text-[#855f18]">Read this policy</summary><p className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap leading-4 text-[#777568]">{policy.content}</p></details>
                  </div>
                ))}
              </div>
              {marketingPolicy && <label className="mt-2 flex items-start gap-2 text-[10px] text-[#6c6b60]"><input type="checkbox" className="mt-0.5 h-3.5 w-3.5 accent-[#07502a]" checked={marketingConsent} onChange={(event) => setMarketingConsent(event.target.checked)}/><span>Optional: I agree to receive Lilland offers and marketing updates. This is not required to book.</span></label>}
            </>
          )}
        </section>

        {(priceError || error) && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error || priceError}</p>}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-[#e8dfcd] pt-4 sm:flex-row">
          <p className="flex items-center gap-2 text-[10px] text-[#777568]"><ShieldCheck size={14} className="text-[#bb8b27}"/> Your information is secure and private.</p>
          <button type="button" onClick={confirm} disabled={busy || !service || !stylist || !slot || price === null || !policiesReady || !policiesAccepted} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#07502a] px-9 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#0b6336] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto">
            {busy ? 'Saving your appointment…' : 'Continue'} <span aria-hidden>→</span>
          </button>
        </div>
        <p className="mt-3 text-center text-[10px] text-[#858173]">After your appointment is saved, you’ll create your customer account and verify your email to claim the booking.</p>
      </div>
    </section>
  );
}
