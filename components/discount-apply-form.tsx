'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
import {calculateDiscountAmount} from '@/lib/salon/finance';
import {kes} from '@/lib/salon/format';
type Rule={id:string;name:string;discount_type:'percentage'|'fixed';discount_value:number;max_discount_amount:number|null};
export function DiscountApplyForm({appointmentId,rules,grossPrice}:{appointmentId:string;rules:Rule[];grossPrice:number}){
 const [ruleId,setRule]=useState(rules[0]?.id??'');const [reason,setReason]=useState('');const [busy,setBusy]=useState(false);const [requestKey,setRequestKey]=useState('');
 const router=useRouter();const {toast}=useToast();
 const selected=rules.find(r=>r.id===ruleId);
 const estimated=selected?calculateDiscountAmount(grossPrice,selected):0;
 async function apply(){
  if(!ruleId||reason.trim().length<5)return;
  setBusy(true);
  const key=requestKey||crypto.randomUUID();setRequestKey(key);
  const r=await fetch('/api/v1/salon/discounts/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({appointmentId,ruleId,reason,idempotencyKey:key})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not apply discount.','error');return;}
  toast('Discount applied and recorded.');setRequestKey('');router.refresh();
 }
 if(!rules.length)return <p className="text-xs text-muted">No active discount rule matches this branch/service.</p>;
 return <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
  <label className="text-xs">Eligible rule<select className="field mt-1" value={ruleId} onChange={e=>setRule(e.target.value)}>{rules.map(r=><option key={r.id} value={r.id}>{r.name} · {r.discount_type==='percentage'?r.discount_value+'%':'KES '+r.discount_value}</option>)}</select></label>
  <label className="text-xs">Reason<input className="field mt-1" value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={500} placeholder="Reason for this discount"/></label>
  <div className="flex items-end"><button className="btn-ghost btn-sm" disabled={busy||reason.trim().length<5||estimated>=grossPrice} onClick={apply}>{busy?'Applying…':'Apply discount'}</button></div>
  <p className="text-xs text-muted sm:col-span-3">Estimated discount: {kes(estimated)} · New price: {kes(Math.max(0,grossPrice-estimated))}. Final amount is recalculated and validated by the database.</p>
 </div>;
}
