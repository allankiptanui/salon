'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtTime } from '@/lib/salon/dates';
import { useToast } from '@/components/ui/toast';

export function ManagerReactivateAppointment({appointmentId}:{appointmentId:string}){
 const [date,setDate]=useState('');const [slots,setSlots]=useState<string[]>([]);const [slot,setSlot]=useState('');const [reason,setReason]=useState('');const [loading,setLoading]=useState(false);const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function load(next:string){
  setDate(next);setSlots([]);setSlot('');if(!next)return;
  setLoading(true);const r=await fetch('/api/v1/salon/appointments/'+appointmentId+'/reschedule-slots?date='+next);
  const j=await r.json().catch(()=>({}));setLoading(false);
  if(!r.ok){toast(j.error?.message??'Could not check availability.','error');return;}
  setSlots(Array.isArray(j.data)?j.data:[]);
 }
 async function reactivate(){
  if(!slot||reason.trim().length<8)return;setBusy(true);
  const r=await fetch('/api/v1/salon/appointments/'+appointmentId+'/reactivate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({startsAt:slot,reason})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Appointment could not be restored. Choose another available slot.','error');if(r.status===409)void load(date);return;}
  toast('Appointment restored and customer/stylist notified.');router.refresh();
 }
 return <details className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-medium">Reactivate cancelled appointment</summary>
  <div className="mt-3 grid gap-2 sm:grid-cols-3">
   <label className="text-xs text-muted">New date<input type="date" className="field mt-1" min={new Date().toLocaleDateString('en-CA')} value={date} onChange={e=>void load(e.target.value)}/></label>
   <label className="text-xs text-muted">Available time<select className="field mt-1" value={slot} onChange={e=>setSlot(e.target.value)} disabled={!slots.length}><option value="">Choose a slot</option>{slots.map(x=><option key={x} value={x}>{fmtTime(x)}</option>)}</select></label>
   <label className="text-xs text-muted">Reason<textarea className="field mt-1 !min-h-10" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} placeholder="Why is this booking being restored?"/></label>
  </div>
  {loading&&<p className="mt-2 text-xs text-muted">Checking service and stylist availability…</p>}
  {date&&!loading&&!slots.length&&<p className="mt-2 text-xs text-muted">No valid slots for this date. Try another date. Existing bookings will not be displaced.</p>}
  <button type="button" className="btn-ghost btn-sm mt-2" disabled={busy||!slot||reason.trim().length<8} onClick={reactivate}>{busy?'Restoring…':'Restore appointment'}</button>
  <p className="mt-1 text-xs text-muted">The original cancellation remains in the audit history. The appointment is restored only if the slot is still available at save time.</p>
 </details>;
}
