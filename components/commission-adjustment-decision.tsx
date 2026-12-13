'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
export function CommissionAdjustmentDecision({id,status}:{id:string;status:'pending'|'approved'}){
 const [busy,setBusy]=useState(false);const [method,setMethod]=useState<'cash'|'bank'|'other'>('bank');const [reference,setReference]=useState('');const [requestKey,setRequestKey]=useState('');const router=useRouter();const {toast}=useToast();
 async function decide(decision:'approved'|'rejected'|'paid'){
  if(busy)return;
  const key=requestKey||crypto.randomUUID();if(decision==='paid')setRequestKey(key);
  setBusy(true);
  try{
   const r=await fetch('/api/v1/salon/commissions/adjustments',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({adjustmentId:id,decision,...(decision==='paid'?{payoutMethod:method,payoutReference:reference,idempotencyKey:key}: {})})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){toast(j.error?.message??'Could not update adjustment.','error');return;}
   toast('Commission adjustment updated.');setRequestKey('');router.refresh();
  }catch{
   toast('Network error. Refresh before retrying; payout requests retain their idempotency key.','error');
  }finally{
   setBusy(false);
  }
 }
 return <div className="flex gap-1">{status==='pending'?<><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('approved')}>Approve</button><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('rejected')}>Reject</button></>:<div className="flex flex-wrap items-center gap-1"><select className="field text-xs" value={method} onChange={e=>setMethod(e.target.value as any)}><option value="bank">Bank</option><option value="cash">Cash</option><option value="other">Other</option></select><input className="field text-xs" value={reference} onChange={e=>setReference(e.target.value)} placeholder="Payout reference" minLength={3} maxLength={120}/><button className="btn-ghost btn-sm" disabled={busy||reference.trim().length<3} onClick={()=>decide('paid')}>Record payout</button></div>}</div>;
}
