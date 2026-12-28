'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
export function CommissionPayoutForm({commissionId}:{commissionId:string}){
 const [method,setMethod]=useState<'cash'|'bank'|'other'>('bank');
 const [reference,setReference]=useState('');const [busy,setBusy]=useState(false);const [requestKey,setRequestKey]=useState('');
 const router=useRouter();const {toast}=useToast();
 async function submit(){
  if(busy)return;
  setBusy(true);
  const key=requestKey||crypto.randomUUID();setRequestKey(key);
  try{
   const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'commission_paid',commissionId,payoutMethod:method,payoutReference:reference,idempotencyKey:key})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){toast(j.error?.message??'Could not record payout.','error');return;}
   toast('Commission payout recorded and staff notified.');setRequestKey('');router.refresh();
  }catch{
   toast('Network error. Retry with the same payout details; the request key is retained to prevent duplicate payouts.','error');
  }finally{
   setBusy(false);
  }
 }
 return <div className="mt-2 flex flex-wrap gap-1">
  <select className="field text-xs" value={method} onChange={e=>setMethod(e.target.value as any)}><option value="bank">Bank</option><option value="cash">Cash</option><option value="other">Other</option></select>
  <input className="field text-xs" value={reference} onChange={e=>setReference(e.target.value)} placeholder="Payout reference" minLength={3} maxLength={120}/>
  <button className="btn-ghost btn-sm" disabled={busy||reference.trim().length<3} onClick={submit}>{busy?'Saving…':'Record payout'}</button>
 </div>;
}
