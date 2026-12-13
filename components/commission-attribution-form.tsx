'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
type Option={id:string;name:string};
export function CommissionAttributionForm({appointmentId,services,stylists,defaultService,defaultStaff,defaultAmount}:{appointmentId:string;services:Option[];stylists:Option[];defaultService:string;defaultStaff:string;defaultAmount:number}){
 const [serviceId,setService]=useState(defaultService);const [staffId,setStaff]=useState(defaultStaff);const [amount,setAmount]=useState(String(defaultAmount));const [reason,setReason]=useState('Service delivery attribution');const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function save(){
  setBusy(true);const r=await fetch(`/api/v1/salon/appointments/${appointmentId}/commission-attributions`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({serviceId,staffId,grossAmount:Number(amount),reason})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not record service attribution.','error');return;}
  toast('Service attribution saved. Add any remaining service splits before marking the appointment complete.');router.refresh();
 }
 return <details className="mt-3"><summary className="cursor-pointer text-xs text-muted underline">Service-level commission attribution</summary>
  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
   <label className="text-xs">Service<select className="field mt-1" value={serviceId} onChange={e=>setService(e.target.value)}>{services.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label className="text-xs">Responsible stylist<select className="field mt-1" value={staffId} onChange={e=>setStaff(e.target.value)}>{stylists.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label className="text-xs">Gross service value (KES)<input className="field mt-1" type="number" min="0" step="1" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   <label className="text-xs">Reason<input className="field mt-1" value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={500}/></label>
   <button className="btn-ghost btn-sm sm:col-span-2 lg:col-span-4" disabled={busy||!serviceId||!staffId||!Number.isInteger(Number(amount))||Number(amount)<0||reason.trim().length<5} onClick={save}>{busy?'Saving…':'Save attribution'}</button>
  </div>
 </details>;
}
