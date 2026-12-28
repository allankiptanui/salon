'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Service = { id: string; name: string; duration_min: number; price: number };
type Stylist = { id: string; name: string; serviceIds: string[] };

export function WalkInBookingForm({ role, branchId, branchName, services, stylists, depositPercent, holdMinutes }: {
  role: string; branchId: string; branchName: string; services: Service[]; stylists: Stylist[]; depositPercent: number; holdMinutes: number;
}) {
  const router = useRouter();
  const [name,setName]=useState('');
  const [recipientName,setRecipientName]=useState('');
  const [recipientAge,setRecipientAge]=useState('18');
  const [phone,setPhone]=useState('');
  const availableServices=useMemo(()=>services.filter((s)=>stylists.some((stylist)=>stylist.serviceIds.includes(s.id))),[services,stylists]);
  const [serviceId,setServiceId]=useState(availableServices[0]?.id??'');
  const [staffId,setStaffId]=useState('');
  const [startsAt,setStartsAt]=useState('');
  const [notes,setNotes]=useState('');
  const [quotedPrice,setQuotedPrice]=useState<number|null>(null);
  const [priceCategory,setPriceCategory]=useState('');
  const [quoteLoading,setQuoteLoading]=useState(false);
  const [quoteError,setQuoteError]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [key,setKey]=useState('');
  const [availableStaffOptions,setAvailableStaffOptions]=useState<{id:string;startsAt:string;delayMinutes:number}[]>([]);
  const [effectiveStartAt,setEffectiveStartAt]=useState('');
  const [availabilityLoading,setAvailabilityLoading]=useState(false);
  const [availabilityError,setAvailabilityError]=useState('');
  const eligible=useMemo(()=>stylists.filter((s)=>s.serviceIds.includes(serviceId)&&availableStaffOptions.some((option)=>option.id===s.id)),[stylists,serviceId,availableStaffOptions]);

  useEffect(()=>{
    if(!recipientName.trim()&&name.trim())setRecipientName(name);
  },[name,recipientName]);

  useEffect(()=>{
    setStaffId('');
    setAvailableStaffOptions([]);
    setEffectiveStartAt('');
    setAvailabilityError('');
    if(!serviceId||!startsAt)return;
    const controller=new AbortController();
    const start=new Date(startsAt);
    if(Number.isNaN(start.getTime()))return;
    setAvailabilityLoading(true);
    const params=new URLSearchParams({branch:branchId,service:serviceId,startsAt:start.toISOString()});
    fetch('/api/v1/salon/walk-ins/availability?'+params.toString(),{signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error?.message??'Could not check stylist availability.');
        if(!controller.signal.aborted)setAvailableStaffOptions(Array.isArray(result.data)?result.data:[]);
      })
      .catch(error=>{if(!controller.signal.aborted)setAvailabilityError(error instanceof Error?error.message:'Could not check stylist availability.');})
      .finally(()=>{if(!controller.signal.aborted)setAvailabilityLoading(false);});
    return ()=>controller.abort();
  },[branchId,serviceId,startsAt]);

  useEffect(()=>{
    const age=recipientAge.trim()===''?Number.NaN:Number(recipientAge);
    if(!serviceId||!Number.isInteger(age)||age<0||age>120){
      setQuotedPrice(null);setPriceCategory('');setQuoteError('Enter a valid recipient age between 0 and 120.');setQuoteLoading(false);return;
    }
    const controller=new AbortController();
    setQuoteLoading(true);setQuotedPrice(null);setPriceCategory('');setQuoteError('');
    fetch(`/api/v1/salon/pricing/quote?branch=${encodeURIComponent(branchId)}&service=${encodeURIComponent(serviceId)}&age=${age}`,{signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error?.message??'Age-based price could not be calculated.');
        if(!controller.signal.aborted){setQuotedPrice(result.data.price);setPriceCategory(result.data.categoryLabel);}
      })
      .catch(error=>{
        if(!controller.signal.aborted)setQuoteError(error instanceof Error?error.message:'Age-based price could not be calculated.');
      })
      .finally(()=>{if(!controller.signal.aborted)setQuoteLoading(false);});
    return ()=>controller.abort();
  },[branchId,serviceId,recipientAge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const age=Number(recipientAge);
    if(!serviceId||!staffId||!startsAt){setMessage('Choose a service, stylist and start time.');return;}
    if(!Number.isInteger(age)||age<0||age>120){setMessage('Enter a valid recipient age.');return;}
    if(recipientName.trim().length<2){setMessage('Enter the name of the person receiving the service.');return;}
    if(age<18&&recipientName.trim().toLowerCase()===name.trim().toLowerCase()){setMessage('Enter the child’s name separately from the parent or guardian.');return;}
    if(quotedPrice===null||quoteLoading||quoteError){setMessage(quoteError||'Wait for the age-based price quote before creating the booking.');return;}
    setBusy(true);setMessage('');
    const requestKey=key||crypto.randomUUID();setKey(requestKey);
    try{
      const response=await fetch('/api/v1/salon/walk-ins',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':requestKey},
        body:JSON.stringify({branchId,customerName:name,recipientName:recipientName.trim(),recipientAge:age,phone,serviceId,staffId,startsAt:effectiveStartAt||new Date(startsAt).toISOString(),notes})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok){setKey('');setMessage(body.error?.message??'Could not create walk-in booking. Correct the details and submit again.');return;}
      setKey('');
      setMessage(`Walk-in booking created at KES ${quotedPrice.toLocaleString()} (${priceCategory}). Collect the required deposit from the booking record to secure the slot.`);
      router.push(`/app/${role}/bookings?walkin=${body.data.appointmentId}`);
      router.refresh();
    }catch{setMessage('Network error. Retry with the same request key to avoid duplicate bookings.');}
    finally{setBusy(false);}
  }

  return <form onSubmit={submit} className="card space-y-4">
    <div><h2 className="font-semibold">Create walk-in booking</h2><p className="mt-1 text-sm text-muted">{branchName} · Deposit policy applies: {depositPercent}% due within {holdMinutes} minutes.</p></div>
    {!availableServices.length?<p className="rounded-xl border border-line p-3 text-sm text-muted">No active stylist is assigned to a service at this branch. Assign branch services and stylist eligibility first.</p>:<>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Parent / customer name<input className="field mt-1" value={name} onChange={(e)=>setName(e.target.value)} minLength={2} maxLength={80} required /></label>
        <label className="text-sm">Contact phone<input className="field mt-1" type="tel" value={phone} onChange={(e)=>setPhone(e.target.value)} placeholder="0712345678 or +254712345678" minLength={9} maxLength={24} required /></label>
        <label className="text-sm">Person receiving the service<input className="field mt-1" value={recipientName} onChange={(e)=>setRecipientName(e.target.value)} minLength={2} maxLength={80} required /></label>
        <label className="text-sm">Recipient age<input className="field mt-1" type="number" inputMode="numeric" min={0} max={120} value={recipientAge} onChange={(e)=>setRecipientAge(e.target.value)} required /></label>
        <label className="text-sm">Service<select className="field mt-1" value={serviceId} onChange={(e)=>{setServiceId(e.target.value);setStaffId('');}} required>
          {availableServices.map((s)=><option key={s.id} value={s.id}>{s.name} · {s.duration_min} min</option>)}
        </select></label>
        <label className="text-sm">Start time (today, within the next two hours)<input className="field mt-1" type="datetime-local" value={startsAt} onChange={(e)=>setStartsAt(e.target.value)} required /></label>
        <label className="text-sm">Available stylist<select className="field mt-1" value={staffId} onChange={(e)=>{const option=availableStaffOptions.find((item)=>item.id===e.target.value);setStaffId(e.target.value);setEffectiveStartAt(option?.startsAt??'');}} disabled={!startsAt||availabilityLoading||!!availabilityError||!eligible.length} required>
          <option value="">{availabilityLoading?'Checking availability…':availabilityError?'Availability unavailable':eligible.length?'Choose an available stylist':'No stylist available at this time'}</option>
          {eligible.map((s)=>{const option=availableStaffOptions.find((item)=>item.id===s.id);return <option key={s.id} value={s.id}>{s.name}{option?.delayMinutes?` · starts ${option.delayMinutes} min later`:''}</option>;})}
        </select>
        {availabilityError&&<span role="alert" className="mt-1 block text-xs text-danger">{availabilityError}</span>}
        {!availabilityLoading&&!availabilityError&&startsAt&&eligible.length===0&&<span className="mt-1 block text-xs text-muted">All qualified stylists are busy, off shift or unavailable for this time.</span>}
        </label>
        <label className="text-sm sm:col-span-2">Notes (optional)<textarea className="field mt-1" value={notes} onChange={(e)=>setNotes(e.target.value)} maxLength={300} rows={2} /></label>
      </div>
      <div className="rounded-xl border border-line bg-surface p-3" aria-live="polite">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Age-based service price</p>
        {quoteLoading?<p className="mt-1 text-sm text-muted">Calculating price…</p>:quoteError?<p role="alert" className="mt-1 text-sm text-danger">{quoteError}</p>:quotedPrice!==null?<p className="mt-1 text-lg font-semibold">KES {quotedPrice.toLocaleString()} <span className="text-sm font-normal text-muted">· {priceCategory}</span></p>:<p className="mt-1 text-sm text-muted">Enter the recipient’s age to calculate the correct price.</p>}
      </div>
      {staffId&&effectiveStartAt&&new Date(effectiveStartAt).getTime()>new Date(startsAt).getTime()&&<p className="rounded-xl bg-champagne/60 p-3 text-sm">This stylist is finishing another appointment. Your walk-in will start {Math.round((new Date(effectiveStartAt).getTime()-new Date(startsAt).getTime())/60000)} minutes later, after that appointment ends.</p>}
      <p className="text-xs text-muted">The booking is created as awaiting deposit. It is not confirmed until the required deposit is recorded. The server rechecks age pricing, stylist clock-out, branch eligibility, approved time off and overlapping appointments.</p>
      <button className="btn" disabled={busy||quoteLoading||quotedPrice===null||!!quoteError||availabilityLoading||!!availabilityError||!eligible.some((s)=>s.id===staffId)}>{busy?'Creating walk-in…':'Create walk-in booking'}</button>
    </>}
    {message&&<p role="status" className="text-sm text-muted">{message}</p>}
  </form>;
}
