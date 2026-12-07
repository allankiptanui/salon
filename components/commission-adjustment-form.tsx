'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
export function CommissionAdjustmentForm({ledgerId,commissionAmount}:{ledgerId:string;commissionAmount:number}){
 const [amount,setAmount]=useState('');const [type,setType]=useState<'adjustment'|'reversal'>('adjustment');const [reason,setReason]=useState('');const [busy,setBusy]=useState(false);const [requestKey,setRequestKey]=useState('');
 const router=useRouter();const {toast}=useToast();
 async function submit(){
  if(busy)return;
  const n=Number(amount);if(!Number.isInteger(n)||n<=0||reason.trim().length<5)return;
  setBusy(true);
  const key=requestKey||crypto.randomUUID();setRequestKey(key);
  try{
   const r=await fetch('/api/v1/salon/commissions/adjustments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ledgerId,amount:type==='reversal'?-n:n,type,reason,idempotencyKey:key})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){toast(j.error?.message??'Could not request adjustment.','error');return;}
   toast('Commission adjustment submitted for admin approval.');setRequestKey('');setAmount('');setReason('');router.refresh();
  }catch{
   toast('Network error. Retry with the same adjustment details; the request key is retained.','error');
  }finally{
   setBusy(false);
  }
 }
 return <details className="mt-2"><summary className="cursor-pointer text-xs text-muted underline">Request adjustment / reversal</summary><div className="mt-2 grid gap-2 sm:grid-cols-3">
  <select className="field text-xs" value={type} onChange={e=>setType(e.target.value as any)}><option value="adjustment">Add / correct amount</option><option value="reversal">Reverse accrued commission</option></select>
  <input className="field text-xs" type="number" min="1" max={commissionAmount} step="1" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="KES amount"/>
  <input className="field text-xs" value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={500} placeholder="Reason"/>
  <button className="btn-ghost btn-sm sm:col-span-3" disabled={busy||!amount||reason.trim().length<5} onClick={submit}>{busy?'Submitting…':'Submit for admin approval'}</button>
 </div></details>;
}
