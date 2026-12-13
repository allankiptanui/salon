'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, MapPin } from 'lucide-react';
import { DatePicker } from '@/components/ui/date-picker';
import { addDays, fmtDay, fmtTime, nairobiToday } from '@/lib/salon/dates';
import { groupSlots } from '@/lib/salon/calendar';
import { duration, initials, kes } from '@/lib/salon/format';

type Staff = { id: string; name: string; photo: string | null; branchId: string | null };
type Service = { id: string; name: string; description: string | null; duration_min: number; price: number; image: string | null; branch_id: string | null; staff: Staff[] };
type Branch = { id: string; name: string; address: string | null; is_primary: boolean };
type Catalog = { branches: Branch[]; services: Service[]; settings: { salonName:string;cancelHours:number;depositPercent:number;paymentHoldMinutes:number } };
type PolicyVersion = { id: string; policy_key: string; version: number; title: string; content: string; effective_from: string; published_at: string | null };
const steps=['Service','Stylist','Date and time','Review'];

export function GuestBookingWizard(){
 const submitting=useRef(false);
 const today=nairobiToday();
 const [catalog,setCatalog]=useState<Catalog|null>(null);
 const [policyVersions,setPolicyVersions]=useState<PolicyVersion[]>([]);
 const [policyLoading,setPolicyLoading]=useState(true);
 const [policyLoadError,setPolicyLoadError]=useState('');
 const [acceptedPolicyIds,setAcceptedPolicyIds]=useState<string[]>([]);
 const [marketingConsent,setMarketingConsent]=useState(false);
 const [loadError,setLoadError]=useState('');
 const [step,setStep]=useState(0);
 const [branchId,setBranchId]=useState('');
 const [serviceId,setServiceId]=useState('');
 const [staffId,setStaffId]=useState('');
 const [date,setDate]=useState(addDays(today,1));
 const [slots,setSlots]=useState<string[]|null>(null);
 const [slot,setSlot]=useState('');
 const [age,setAge]=useState('18');
 const [recipientName,setRecipientName]=useState('');
 const [fullName,setFullName]=useState('');
 const [email,setEmail]=useState('');
 const [phone,setPhone]=useState('');
 const [notes,setNotes]=useState('');
 const [price,setPrice]=useState<number|null>(null);
 const [categoryLabel,setCategoryLabel]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [availabilityError,setAvailabilityError]=useState('');
 const [done,setDone]=useState(false);
 const [bookingId,setBookingId]=useState('');
 const [key,setKey]=useState(()=>crypto.randomUUID());
 const branch=catalog?.branches.find(x=>x.id===branchId);
 const service=catalog?.services.find(x=>x.id===serviceId);
 const stylist=service?.staff.find(x=>x.id===staffId);
 const staff=useMemo(()=>service?.staff.filter(x=>x.branchId===branchId)||[],[service,branchId]);
 const bookingPolicy=policyVersions.find(p=>p.policy_key==='booking');
 const cancellationPolicy=policyVersions.find(p=>p.policy_key==='cancellations_refunds');
 const marketingPolicy=policyVersions.find(p=>p.policy_key==='marketing_consent');
 const requiredPolicies=[bookingPolicy,cancellationPolicy].filter((p):p is PolicyVersion=>Boolean(p));
 const policiesReady=Boolean(bookingPolicy&&cancellationPolicy&&!policyLoading&&!policyLoadError);
 const policiesAccepted=policiesReady&&requiredPolicies.every(p=>acceptedPolicyIds.includes(p.id));

 useEffect(()=>{let active=true;fetch('/api/v1/public/booking/policies',{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not load current salon policies.');return j.data;}).then(data=>{if(active)setPolicyVersions([...(data.required??[]),...(data.marketing?[data.marketing]:[])]);}).catch(e=>{if(active)setPolicyLoadError(e instanceof Error?e.message:'Could not load current salon policies.');}).finally(()=>{if(active)setPolicyLoading(false);});return()=>{active=false;};},[]);

 useEffect(()=>{let active=true;fetch('/api/v1/public/booking/catalog',{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not load booking details.');return j.data as Catalog;}).then(data=>{if(active){setCatalog(data);const primary=data.branches.find(x=>x.is_primary)||data.branches[0];if(primary)setBranchId(primary.id);}}).catch(e=>{if(active)setLoadError(e instanceof Error?e.message:'Could not load booking details.');});return()=>{active=false;};},[]);

 useEffect(()=>{let active=true;setPrice(null);setCategoryLabel('');setError('');if(!branchId||!serviceId||!age.trim()||!Number.isInteger(Number(age))||Number(age)<0||Number(age)>120){return;}
  fetch('/api/v1/public/booking/quote?'+new URLSearchParams({branch:branchId,service:serviceId,age}),{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Price unavailable.');return j.data;}).then(v=>{if(active){setPrice(v.price);setCategoryLabel(v.categoryLabel);}}).catch(e=>{if(active){setPrice(null);setError(e instanceof Error?e.message:'Price unavailable.');}});return()=>{active=false;};
 },[branchId,serviceId,age]);

 useEffect(()=>{let active=true;if(!branchId||!serviceId||!staffId){setSlots(null);setAvailabilityError('');return;}
  const params=new URLSearchParams({branch:branchId,service:serviceId,staff:staffId,date});
  setSlots(null);setAvailabilityError('');
  fetch('/api/v1/public/booking/slots?'+params,{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Availability unavailable.');return j.data as string[];}).then(v=>{if(active){setSlots(v);if(!v.includes(slot))setSlot('');}}).catch(e=>{if(active){setSlots([]);setAvailabilityError(e instanceof Error?e.message:'Availability unavailable.');}});return()=>{active=false;};
 },[branchId,serviceId,staffId,date]);

 function changeBranch(id:string){setBranchId(id);setServiceId('');setStaffId('');setSlot('');setSlots(null);setStep(0);setKey(crypto.randomUUID());}
 function chooseService(id:string){setServiceId(id);setStaffId('');setSlot('');setError('');setStep(1);}
 function chooseStaff(id:string){setStaffId(id);setSlot('');setStep(2);}
 async function confirm(){
  if(submitting.current||busy||!service||!staffId||!slot||price===null)return;
  if(recipientName.trim().length<2||fullName.trim().length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())){setError('Enter your name, a valid email address, and the service recipient name.');return;}
  if(!policiesReady){setError('Online booking is unavailable until the salon publishes its booking and cancellation terms. Please contact reception.');return;}
  if(!policiesAccepted){setError('Please read and accept the current booking and cancellation terms to continue.');return;}
  if(marketingConsent&&!marketingPolicy){setError('The optional marketing notice is not available. Leave marketing consent unchecked and try again.');return;}
  submitting.current=true;
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/v1/public/booking',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({branchId,serviceId,staffId,startsAt:slot,fullName:fullName.trim(),email:email.trim(),phone:phone.trim(),recipientAge:Number(age),recipientName:recipientName.trim(),notes:notes.trim(),acceptedPolicyVersionIds:requiredPolicies.map(p=>p.id),marketingConsent,marketingPolicyVersionId:marketingConsent?marketingPolicy?.id??null:null})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok){setError(result.error?.message||'Booking could not be created.');if(response.status===409){setStep(2);setKey(crypto.randomUUID());}return;}
   setBookingId(result.data.id);setDone(true);return;
  }catch{setError('Network error. Your booking was not confirmed; retry using the same form.');}
  finally{submitting.current=false;setBusy(false);}
 }

 if(loadError)return <div className="card mx-auto max-w-xl"><p role="alert" className="text-sm text-danger">{loadError}</p><button className="btn-ghost mt-3" onClick={()=>location.reload()}>Try again</button></div>;
 if(!catalog)return <div className="card mx-auto max-w-xl text-sm text-muted">Loading services and availability…</div>;
 if(!catalog.branches.length)return <div className="card mx-auto max-w-xl text-sm">Online booking is unavailable because there are no active branches.</div>;

 if(done&&service&&slot)return <section className="card mx-auto max-w-xl rounded-[2rem] p-7 text-center shadow-lifted sm:p-9">
  <CheckCircle2 className="mx-auto h-12 w-12 text-brand" aria-hidden/>
  <h2 className="mt-3 font-display text-3xl font-semibold">Booking received</h2>
  <p className="mt-2 text-sm leading-6 text-muted">Your appointment is saved as pending. The next required step is to create your customer account and verify your email so you can claim and manage this booking.</p>
  <p className="mt-4 inline-flex rounded-full bg-champagne px-4 py-2 text-sm font-semibold">Reference #{bookingId.slice(0,8).toUpperCase()}</p>
  <dl className="mx-auto mt-5 max-w-sm space-y-2 rounded-2xl bg-champagne/50 p-4 text-left text-sm">
   <div className="flex justify-between gap-4"><dt className="text-muted">Branch</dt><dd>{branch?.name}</dd></div>
   <div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd>{service.name}</dd></div>
   <div className="flex justify-between gap-4"><dt className="text-muted">Stylist</dt><dd>{stylist?.name}</dd></div>
   <div className="flex justify-between gap-4"><dt className="text-muted">When</dt><dd>{fmtDay(date)}, {fmtTime(slot)}</dd></div>
   <div className="flex justify-between gap-4"><dt className="text-muted">Price</dt><dd>{kes(price??0)} · {categoryLabel}</dd></div>
  </dl>
  <p className="mt-4 rounded-xl border border-line p-3 text-sm">Create your customer account next. We will send an email verification link to {email} so you can verify your address and attach this booking to your account.</p>
  <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
   <Link className="btn" href="/signup?next=%2Fapp%2Fcustomer%2Fappointments">Create account and claim booking</Link>
   <Link className="btn-ghost" href="/login?next=%2Fapp%2Fcustomer%2Fappointments">Already have an account? Sign in</Link>
  </div>
 </section>;

 return <div className="mx-auto max-w-6xl">
  <div className="overflow-hidden rounded-[2rem] border border-line bg-card shadow-lifted">
   <div className="flex flex-col gap-5 border-b border-line bg-champagne/20 px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-8">
    <div><p className="eyebrow">Appointment details</p><p className="mt-1 font-display text-xl font-semibold sm:text-2xl">A few details, then you’re all set.</p><p className="mt-1 text-sm text-muted">Choose your preferred branch and follow the steps below.</p></div>
    <div className="w-full sm:max-w-xs"><label className="label" htmlFor="guest-branch"><MapPin size={13} className="mr-1 inline" aria-hidden/> Salon branch</label><select id="guest-branch" className="field bg-card" value={branchId} onChange={e=>changeBranch(e.target.value)}>{catalog.branches.map(b=><option key={b.id} value={b.id}>{b.name}{b.address?' · '+b.address:''}</option>)}</select></div>
   </div>
   <div className="space-y-7 p-5 sm:p-8">
    <ol className="grid grid-cols-4 gap-3" aria-label="Booking steps">{steps.map((name,i)=><li key={name} aria-current={i===step?'step':undefined}><div className={'mb-2 flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold '+(i<step?'bg-brand text-white':i===step?'bg-gold text-fg ring-4 ring-gold/15':'bg-champagne text-muted')}>{i<step?<CheckCircle2 size={16}/>:i+1}</div><p className={'text-xs sm:text-sm '+(i===step?'font-semibold text-fg':'text-muted')}>{name}</p></li>)}</ol>
  {step>0&&<button type="button" className="btn-ghost inline-flex items-center gap-2" onClick={()=>setStep(step-1)}><ArrowLeft size={16}/>Back</button>}

  {step===0&&<section className="space-y-5">
   <div><h2 className="font-display text-3xl font-semibold">Choose your service</h2><p className="mt-1 text-sm text-muted">Select a service and tell us who it is for.</p></div>
   <div className="grid gap-3 sm:grid-cols-2">{catalog.services.filter(s=>!s.branch_id||s.branch_id===branchId).map(s=><button key={s.id} type="button" onClick={()=>chooseService(s.id)} className={'card card-hover flex w-full text-left '+(serviceId===s.id?'border-brand bg-brand/5 ring-2 ring-brand/20':'')}>{s.image&&<span className="relative mr-4 h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-champagne"><Image src={s.image} alt="" fill className="object-cover"/></span>}<span><strong className="font-display text-lg">{s.name}</strong><span className="mt-1 block text-sm text-muted">{s.description}</span><span className="mt-2 block text-xs text-muted">{duration(s.duration_min)} · Age-based price</span></span></button>)}</div>
   {serviceId&&<p className="text-xs text-muted">Selected: {service?.name}</p>}
   {service&&<button className="btn" onClick={()=>setStep(1)}>Continue</button>}
  </section>}

  {step===1&&service&&<section className="space-y-5"><div><h2 className="font-display text-3xl font-semibold">Choose your stylist</h2><p className="mt-1 text-sm text-muted">{service.name}</p></div>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{staff.map(st=><button key={st.id} type="button" onClick={()=>chooseStaff(st.id)} className={'card card-hover flex items-center gap-3 text-left '+(staffId===st.id?'border-brand ring-2 ring-brand/20':'')}><span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-champagne font-display text-gold">{st.photo?<Image src={st.photo} alt="" fill className="object-cover"/>:initials(st.name)}</span><span className="font-medium">{st.name}</span></button>)}</div>
   {!staff.length&&<p className="card text-sm text-muted">No stylist is available for this service at the selected branch.</p>}
  </section>}

  {step===2&&service&&<section className="space-y-5"><div><h2 className="font-display text-3xl font-semibold">Choose a date and time</h2><p className="mt-1 text-sm text-muted">{service.name} with {stylist?.name}</p></div>
   <div className="grid gap-5 md:grid-cols-[minmax(0,22rem)_1fr]"><DatePicker value={date} min={today} max={addDays(today,30)} onChange={setDate}/><div className="min-w-0"><p className="mb-3 flex items-center gap-2 font-medium"><CalendarDays size={16} className="text-gold" aria-hidden/>{fmtDay(date)}</p>{slots===null?<p className="rounded-2xl border border-line bg-champagne/20 p-4 text-sm text-muted"><Clock3 size={15} className="mr-2 inline" aria-hidden/>Checking live availability…</p>:availabilityError?<p role="alert" className="rounded-2xl border border-danger/25 bg-danger/5 p-4 text-sm text-danger">We couldn’t load available times. {availabilityError}</p>:slots.length===0?<p className="rounded-2xl border border-line bg-champagne/20 p-4 text-sm text-muted">No times are available for this stylist on this date. Please choose another date or stylist.</p>:groupSlots(slots).map(group=><div key={group.label} className="mb-4"><p className="label">{group.label}</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{group.slots.map(t=><button key={t} type="button" aria-pressed={slot===t} onClick={()=>setSlot(t)} className={'min-h-11 rounded-xl border px-2 text-sm font-medium transition '+(slot===t?'border-brand bg-brand text-white shadow-sm':'border-line bg-card hover:border-gold hover:bg-champagne/20')}>{fmtTime(t)}</button>)}</div></div>)}</div></div>
   <div className="max-w-sm space-y-3"><div><label className="label" htmlFor="guest-age">Recipient age</label><input id="guest-age" className="field" type="number" min="0" max="120" value={age} onChange={e=>setAge(e.target.value)}/></div><div><label className="label" htmlFor="guest-recipient">Recipient name</label><input id="guest-recipient" className="field" maxLength={80} value={recipientName} onChange={e=>setRecipientName(e.target.value)}/></div>{price!==null&&<p className="text-sm font-medium">{categoryLabel} price: {kes(price)}</p>}</div>
   <button className="btn" disabled={!slot||price===null||recipientName.trim().length<2} onClick={()=>{setError('');setStep(3);}}>Continue</button>
  </section>}

  {step===3&&service&&<section className="mx-auto max-w-xl space-y-4"><div><h2 className="font-display text-3xl font-semibold">Your details and confirmation</h2><p className="mt-1 text-sm text-muted">You can book now and create your account immediately after.</p></div>
   <div className="card space-y-3"><dl className="space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-muted">Branch</dt><dd>{branch?.name}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd>{service.name}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted">Stylist</dt><dd>{stylist?.name}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted">Time</dt><dd>{fmtDay(date)}, {fmtTime(slot)}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted">Price</dt><dd className="font-semibold">{price===null?'—':kes(price)} · {categoryLabel}</dd></div></dl>
    <div><label className="label" htmlFor="guest-name">Your full name</label><input id="guest-name" className="field" autoComplete="name" maxLength={80} value={fullName} onChange={e=>setFullName(e.target.value)}/></div>
    <div><label className="label" htmlFor="guest-email">Email address</label><input id="guest-email" className="field" type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/><p className="mt-1 text-xs text-muted">We use this address to verify your account and attach the booking to it.</p></div>
    <div><label className="label" htmlFor="guest-phone">Phone (optional)</label><input id="guest-phone" className="field" type="tel" autoComplete="tel" maxLength={24} value={phone} onChange={e=>setPhone(e.target.value)}/></div>
    <div><label className="label" htmlFor="guest-notes">Notes (optional)</label><textarea id="guest-notes" className="field min-h-20" maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)}/></div>
    <section className="rounded-xl border border-line bg-champagne/20 p-4" aria-labelledby="booking-consent-heading">
     <h3 id="booking-consent-heading" className="text-sm font-semibold">Booking terms and privacy</h3>
     {policyLoading?<p className="mt-2 text-xs text-muted">Loading the salon’s current policy versions…</p>:policyLoadError?<p role="alert" className="mt-2 text-xs text-danger">{policyLoadError}</p>:!policiesReady?<p role="alert" className="mt-2 text-xs text-danger">Online booking is not ready yet. The salon must publish its booking terms and cancellation policy before customers can confirm appointments. Please contact reception.</p>:<>
      <p className="mt-1 text-xs text-muted">Please review and accept both current policy versions. Your acceptance is recorded against this booking.</p>
      {requiredPolicies.map(policy=><div key={policy.id} className="mt-3 rounded-lg border border-line bg-card p-3">
       <label className="flex items-start gap-2 text-sm"><input className="mt-1 h-4 w-4 shrink-0 accent-brand" type="checkbox" checked={acceptedPolicyIds.includes(policy.id)} onChange={e=>setAcceptedPolicyIds(current=>e.target.checked?[...current.filter(id=>id!==policy.id),policy.id]:current.filter(id=>id!==policy.id))}/><span><span className="font-medium">{policy.title}</span><span className="block text-xs text-muted">Version {policy.version} · Effective {new Date(policy.effective_from).toLocaleDateString('en-KE')}</span><span className="block text-xs">I have read and accept this policy.</span></span></label>
       <details className="mt-2 text-xs"><summary className="cursor-pointer text-brand">Read policy</summary><p className="mt-2 whitespace-pre-wrap leading-5 text-muted">{policy.content}</p></details>
      </div>)}
      {marketingPolicy?<div className="mt-3 border-t border-line pt-3">
       <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={marketingConsent} onChange={e=>setMarketingConsent(e.target.checked)}/><span><b>Optional:</b> I agree to receive Lilland promotional offers and marketing updates. This is not required to book.</span></label>
       <details className="mt-2 text-xs"><summary className="cursor-pointer text-brand">Read marketing notice · version {marketingPolicy.version}</summary><p className="mt-2 whitespace-pre-wrap text-muted">{marketingPolicy.content}</p></details>
      </div>:<p className="mt-3 text-xs text-muted">Promotional messages are not enabled for consent until the salon publishes a separate marketing notice. You will not be enrolled in marketing by booking.</p>}
     </>}
    </section>
    {error&&<p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
    <button type="button" onClick={confirm} className="btn w-full" disabled={busy||price===null||!slot||!policiesReady||!policiesAccepted}>{busy?'Saving booking…':'Confirm booking'}</button>
    <p className="text-xs text-muted">Your appointment is reserved for up to 48 hours while you create and verify your customer account. After the booking is linked to your account, the {catalog.settings.depositPercent}% deposit payment window of {catalog.settings.paymentHoldMinutes} minutes begins.</p>
   </div>
  </section>}
  {error&&step!==3&&<p role="alert" className="text-sm text-danger">{error}</p>}
  <p className="flex items-center justify-center gap-2 text-center text-xs text-muted"><CalendarDays size={14} aria-hidden/> Prices are shown in Kenyan shillings (KSh).</p>
   </div>
  </div>
 </div>;
}
