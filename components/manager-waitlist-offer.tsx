'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtTime } from '@/lib/salon/dates';
import { useToast } from '@/components/ui/toast';

type Stylist={id:string;name:string};
export function ManagerWaitlistOffer({id,staff,preferredStaffId}:{id:string;staff:Stylist[];preferredStaffId:string|null}){
 const preferredIsQualified=!!preferredStaffId&&staff.some(x=>x.id===preferredStaffId);
 const [staffId,setStaff]=useState(preferredIsQualified?preferredStaffId!:staff[0]?.id??'');
 const [date,setDate]=useState('');
 const [slots,setSlots]=useState<string[]>([]);
 const [slot,setSlot]=useState('');
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(false);
 const router=useRouter();const {toast}=useToast();

 async function load(next:string,nextStaff=staffId){
  setDate(next);setSlots([]);setSlot('');if(!next||!nextStaff)return;
  setLoading(true);
  try{
   const r=await fetch('/api/v1/salon/waitlist/'+id+'/slots?date='+next+'&staff='+nextStaff);
   const j=await r.json().catch(()=>({}));
   if(!r.ok){toast(j.error?.message??'Could not load slots.','error');return;}
   setSlots(Array.isArray(j.data)?j.data:[]);
  }catch{toast('Network error. Availability could not be checked.','error');}
  finally{setLoading(false);}
 }
 async function offer(){
  if(!slot||!staffId||busy)return;
  setBusy(true);
  try{
   const r=await fetch('/api/v1/salon/waitlist/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'offer',startsAt:slot,staffId})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){toast(j.error?.message??'Could not offer this slot.','error');return;}
   toast('Thirty-minute waitlist offer sent to the customer.');
   router.refresh();
  }catch{toast('Network error. The offer was not confirmed; refresh the waitlist before retrying.','error');}
  finally{setBusy(false);}
 }
 return <div className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-3">
  <label className="text-xs text-muted">Qualified stylist<select className="field mt-1" value={staffId} onChange={e=>{setStaff(e.target.value);void load(date,e.target.value)}}><option value="">Choose stylist</option>{staff.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
  <label className="text-xs text-muted">Date<input type="date" className="field mt-1" min={new Date().toLocaleDateString('en-CA')} value={date} onChange={e=>void load(e.target.value)}/></label>
  <label className="text-xs text-muted">Available slot<select className="field mt-1" value={slot} onChange={e=>setSlot(e.target.value)} disabled={!slots.length}><option value="">Choose slot</option>{slots.map(x=><option key={x} value={x}>{fmtTime(x)}</option>)}</select></label>
  {loading&&<p className="text-xs text-muted">Checking availability…</p>}
  {date&&!loading&&!slots.length&&<p className="text-xs text-muted">No available slots for this date.</p>}
  <button type="button" className="btn-ghost btn-sm sm:col-span-3 sm:justify-self-start" disabled={busy||!slot||!staffId} onClick={offer}>{busy?'Sending…':'Offer 30-minute slot'}</button>
  <p className="text-xs text-muted sm:col-span-3">An offer is not a reservation. The slot is secured only when the customer accepts and completes the standard booking/deposit steps.</p>
 </div>;
}
