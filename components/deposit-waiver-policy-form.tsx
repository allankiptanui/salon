'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function DepositWaiverPolicyForm({enabled,loyaltyMinVisits}:{enabled:boolean;loyaltyMinVisits:number}){
 const [active,setActive]=useState(enabled);const [visits,setVisits]=useState(String(loyaltyMinVisits));const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function save(){
  setBusy(true);const r=await fetch('/api/v1/admin/deposit-waiver-policy',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:active,loyaltyMinVisits:Number(visits)})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not save waiver policy.','error');return;}
  toast('Deposit waiver policy updated and audited.');router.refresh();
 }
 return <section className="card space-y-4">
  <h2 className="font-semibold">Deposit waiver controls</h2>
  <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={active} onChange={e=>setActive(e.target.checked)}/> Allow managers to apply approved deposit waiver policies</label>
  <label className="block text-sm">Completed visits required for loyalty reward<input className="field mt-1 max-w-xs" type="number" min="1" max="50" value={visits} onChange={e=>setVisits(e.target.value)}/></label>
  <div className="rounded-xl bg-champagne/50 p-3 text-sm"><p className="font-medium">Supported policy bases</p><ul className="mt-2 list-disc space-y-1 pl-5 text-muted"><li>Manager discretion — mandatory reason and full audit trail</li><li>Loyalty reward — customer must meet the configured completed-visit threshold</li><li>Service recovery — customer must have a published low-rated review within the previous 90 days</li></ul></div>
  <p className="text-xs text-muted">A waiver is not a payment. Customers are told that bookings with paid deposits may receive priority under the published policy. Admin changes are audited.</p>
  <button className="btn" type="button" disabled={busy||Number(visits)<1||Number(visits)>50} onClick={save}>{busy?'Saving…':'Save waiver policy'}</button>
 </section>;
}
