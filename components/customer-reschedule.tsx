'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtTime } from '@/lib/salon/dates';
import { useToast } from '@/components/ui/toast';

export function CustomerReschedule({appointmentId,manager=false}:{appointmentId:string;manager?:boolean}){
 const [date,setDate]=useState('');const [slots,setSlots]=useState<string[]>([]);const [slot,setSlot]=useState('');const [loading,setLoading]=useState(false);const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function load(next:string){
  setDate(next);setSlots([]);setSlot('');if(!next)return;
  setLoading(true);const r=await fetch('/api/v1/salon/appointments/'+appointmentId+'/reschedule-slots?date='+next);
  const j=await r.json().catch(()=>({}));setLoading(false);
  if(!r.ok){toast(j.error?.message??'Could not load available times.','error');return;}
  setSlots(Array.isArray(j.data)?j.data:[]);
 }
 async function save(){
  if(!slot)return;setBusy(true);
  const r=await fetch('/api/v1/salon/appointments/'+appointmentId+'/reschedule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({startsAt:slot,reason:manager?'Manager rescheduled appointment':'Customer requested a new appointment time'})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not reschedule. Choose another time.','error');if(r.status===409)void load(date);return;}
  toast('Appointment rescheduled. The customer, stylist and calendar have been notified.');router.refresh();
 }
 const minDate=new Date().toLocaleDateString('en-CA');
 return <details className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-medium">Change appointment time</summary>
  <div className="mt-3 space-y-2"><label className="block text-xs text-muted">New date<input type="date" className="field mt-1" min={minDate} value={date} onChange={e=>void load(e.target.value)}/></label>
  {loading?<p className="text-xs text-muted">Checking available times…</p>:date&&!slots.length?<p className="text-xs text-muted">No available times for this date. Try another day.</p>:slots.length>0&&<><label className="block text-xs text-muted">Available time<select className="field mt-1" value={slot} onChange={e=>setSlot(e.target.value)}><option value="">Choose a time</option>{slots.map(x=><option key={x} value={x}>{fmtTime(x)}</option>)}</select></label><button type="button" className="btn-ghost btn-sm" disabled={busy||!slot} onClick={save}>{busy?'Rescheduling…':'Confirm new time'}</button></>}
  <p className="text-xs text-muted">Your current deposit and payment record are preserved. The new time is confirmed only if it is still available when saved. The salon&apos;s rescheduling policy applies.</p></div>
 </details>;
}
