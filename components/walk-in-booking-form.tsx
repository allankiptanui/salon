'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Service = { id: string; name: string; duration_min: number; price: number };
type Stylist = { id: string; name: string; serviceIds: string[] };

export function WalkInBookingForm({ role, branchId, branchName, services, stylists, depositPercent, holdMinutes }: {
  role: string; branchId: string; branchName: string; services: Service[]; stylists: Stylist[]; depositPercent: number; holdMinutes: number;
}) {
  const router = useRouter();
  const [name,setName]=useState('');
  const [phone,setPhone]=useState('');
  const availableServices=useMemo(()=>services.filter((s)=>stylists.some((stylist)=>stylist.serviceIds.includes(s.id))),[services,stylists]);
  const [serviceId,setServiceId]=useState(availableServices[0]?.id??'');
  const [staffId,setStaffId]=useState('');
  const [startsAt,setStartsAt]=useState('');
  const [notes,setNotes]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [key,setKey]=useState('');
  const eligible=useMemo(()=>stylists.filter((s)=>s.serviceIds.includes(serviceId)),[stylists,serviceId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!serviceId||!staffId||!startsAt){setMessage('Choose a service, stylist and start time.');return;}
    setBusy(true);setMessage('');
    const requestKey=key||crypto.randomUUID();setKey(requestKey);
    try{
      const response=await fetch('/api/v1/salon/walk-ins',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':requestKey},
        body:JSON.stringify({branchId,customerName:name,phone,serviceId,staffId,startsAt:new Date(startsAt).toISOString(),notes})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok){setMessage(body.error?.message??'Could not create walk-in booking.');return;}
      setKey('');
      setMessage('Walk-in booking created. Collect the required cash deposit from the booking record to secure the slot.');
      router.push(`/app/${role}/bookings?walkin=${body.data.appointmentId}`);
      router.refresh();
    }catch{setMessage('Network error. Retry with the same request key to avoid duplicate bookings.');}
    finally{setBusy(false);}
  }

  return <form onSubmit={submit} className="card space-y-4">
    <div><h2 className="font-semibold">Create walk-in booking</h2><p className="mt-1 text-sm text-muted">{branchName} · Deposit policy applies: {depositPercent}% due within {holdMinutes} minutes.</p></div>
    {!availableServices.length?<p className="rounded-xl border border-line p-3 text-sm text-muted">No active stylist is assigned to a service at this branch. Assign branch services and stylist eligibility first.</p>:<>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Customer name<input className="field mt-1" value={name} onChange={(e)=>setName(e.target.value)} minLength={2} maxLength={80} required /></label>
        <label className="text-sm">Customer phone<input className="field mt-1" type="tel" value={phone} onChange={(e)=>setPhone(e.target.value)} placeholder="0712345678 or +254712345678" minLength={9} maxLength={24} required /></label>
        <label className="text-sm">Service<select className="field mt-1" value={serviceId} onChange={(e)=>{setServiceId(e.target.value);setStaffId('');}} required>
          {availableServices.map((s)=><option key={s.id} value={s.id}>{s.name} · KES {s.price.toLocaleString()} · {s.duration_min} min</option>)}
        </select></label>
        <label className="text-sm">Available stylist<select className="field mt-1" value={staffId} onChange={(e)=>setStaffId(e.target.value)} required>
          <option value="">Choose stylist</option>{eligible.map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
        <label className="text-sm sm:col-span-2">Start time (today, within the next two hours)<input className="field mt-1" type="datetime-local" value={startsAt} onChange={(e)=>setStartsAt(e.target.value)} required /></label>
        <label className="text-sm sm:col-span-2">Notes (optional)<textarea className="field mt-1" value={notes} onChange={(e)=>setNotes(e.target.value)} maxLength={300} rows={2} /></label>
      </div>
      <p className="text-xs text-muted">The booking is created as awaiting deposit. It is not confirmed until the required deposit is recorded. The system checks the stylist's working hours and overlapping appointments.</p>
      <button className="btn" disabled={busy}>{busy?'Creating walk-in…':'Create walk-in booking'}</button>
    </>}
    {message&&<p role="status" className="text-sm text-muted">{message}</p>}
  </form>;
}
