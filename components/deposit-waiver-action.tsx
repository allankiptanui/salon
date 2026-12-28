'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function DepositWaiverAction({appointmentId}:{appointmentId:string}){
 const [policy,setPolicy]=useState('manager_discretion');const [reason,setReason]=useState('');const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function waive(){
  setBusy(true);const r=await fetch('/api/v1/salon/appointments/'+appointmentId+'/deposit-waiver',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({policy,reason})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Deposit waiver could not be applied.','error');return;}
  toast('Deposit waived. Customer and admin notifications sent.');router.refresh();
 }
 return <details className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-medium">Apply deposit waiver</summary>
  <div className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr_auto]">
   <label className="text-xs text-muted">Policy basis<select className="field mt-1" value={policy} onChange={e=>setPolicy(e.target.value)}><option value="manager_discretion">Manager discretion</option><option value="loyalty_reward">Loyalty reward (visit threshold)</option><option value="service_recovery">Service recovery (low rating)</option></select></label>
   <label className="text-xs text-muted">Reason<textarea className="field mt-1 !min-h-10" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} placeholder="Record the reason for this waiver"/></label>
   <button type="button" className="btn-ghost self-end" disabled={busy||reason.trim().length<8} onClick={waive}>{busy?'Applying…':'Waive deposit'}</button>
  </div>
  <p className="mt-1 text-xs text-muted">Paid deposits may receive priority under the published booking policy. A waiver is not payment and is recorded in the audit trail.</p>
 </details>;
}
