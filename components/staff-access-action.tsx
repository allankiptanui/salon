'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function StaffAccessAction({id,name,active}:{id:string;name:string;active:boolean}){
 const router=useRouter();const [reason,setReason]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 async function update(){
  setBusy(true);setMessage('');
  try{
   const r=await fetch(`/api/v1/manager/staff/${id}/suspension`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:!active,reason})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(j.error?.message??'Could not update staff access.');
   setMessage(active?'Staff access suspended.':'Staff access restored.');setReason('');router.refresh();
  }catch(e){setMessage(e instanceof Error?e.message:'Could not update staff access.');}
  finally{setBusy(false);}
 }
 return <div className="card space-y-2">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">{name} · Account access</p><p className="text-xs text-muted">{active?'Active salon account':'Suspended from this salon'}</p></div><span className={`rounded-full px-2 py-1 text-xs ${active?'bg-ok/10 text-ok':'bg-danger/10 text-danger'}`}>{active?'Active':'Suspended'}</span></div>
  <label className="block text-xs text-muted">Reason for {active?'suspension':'restoration'}<input className="field mt-1" maxLength={1000} minLength={5} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Record the reason for this action"/></label>
  <div className="flex flex-wrap items-center gap-3"><button className={active?'btn-ghost text-danger':'btn-ghost'} disabled={busy||reason.trim().length<5} onClick={()=>void update()}>{busy?'Saving…':active?'Suspend staff account':'Restore staff account'}</button>{message&&<p role="status" className="text-xs text-muted">{message}</p>}</div>
  <p className="text-xs text-muted">Only this salon membership is affected. Global platform access is unchanged. Future bookings must be resolved before suspension.</p>
 </div>;
}
