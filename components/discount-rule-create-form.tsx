'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
type Option={id:string;name:string;branch_id?:string|null};
function localDateTime(){const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);}
export function DiscountRuleCreateForm({branches,services}:{branches:Option[];services:Option[]}){
 const [name,setName]=useState('');const [branchId,setBranch]=useState('');const [serviceId,setService]=useState('');
 const [discountType,setType]=useState<'percentage'|'fixed'>('percentage');const [discountValue,setValue]=useState('10');const [cap,setCap]=useState('');
 const [startsAt,setStarts]=useState(localDateTime());
 const servicesForBranch=services.filter(x=>!x.branch_id||!branchId||x.branch_id===branchId);const [endsAt,setEnds]=useState('');
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function save(){
  setBusy(true);
  const r=await fetch('/api/v1/admin/discount-rules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
   name,branchId:branchId||null,serviceId:serviceId||null,discountType,discountValue:Number(discountValue),
   maxDiscountAmount:cap?Number(cap):null,startsAt:new Date(startsAt).toISOString(),endsAt:endsAt?new Date(endsAt).toISOString():null
  })});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not create discount rule.','error');return;}
  toast('Discount rule created.');setName('');router.refresh();
 }
 return <section className="card space-y-3">
  <h2 className="font-semibold">Configure discount rule</h2>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   <label className="text-sm">Rule name<input className="field mt-1" value={name} onChange={e=>setName(e.target.value)} minLength={3} maxLength={100}/></label>
   <label className="text-sm">Branch<select className="field mt-1" value={branchId} onChange={e=>setBranch(e.target.value)}><option value="">All branches</option>{branches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label className="text-sm">Service<select className="field mt-1" value={serviceId} onChange={e=>setService(e.target.value)}><option value="">All services</option>{servicesForBranch.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label className="text-sm">Type<select className="field mt-1" value={discountType} onChange={e=>setType(e.target.value as any)}><option value="percentage">Percentage</option><option value="fixed">Fixed KES</option></select></label>
   <label className="text-sm">Value<input className="field mt-1" type="number" min="0.01" max={discountType==='percentage'?100:100000} step="0.01" value={discountValue} onChange={e=>setValue(e.target.value)}/></label>
   <label className="text-sm">Maximum discount (KES, optional)<input className="field mt-1" type="number" min="1" step="1" value={cap} onChange={e=>setCap(e.target.value)}/></label>
   <label className="text-sm">Starts at<input className="field mt-1" type="datetime-local" value={startsAt} onChange={e=>setStarts(e.target.value)}/></label>
   <label className="text-sm">Ends at (optional)<input className="field mt-1" type="datetime-local" value={endsAt} onChange={e=>setEnds(e.target.value)}/></label>
  </div>
  <p className="text-xs text-muted">Rules cannot be stacked. Managers can apply eligible rules only within their assigned branches. Discounts cannot be added after successful payment.</p>
  <button className="btn" disabled={busy||name.trim().length<3||Number(discountValue)<=0} onClick={save}>{busy?'Saving…':'Create rule'}</button>
 </section>;
}
