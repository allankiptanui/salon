'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function CommissionRuleForm({branches,services}:{branches:{id:string;name:string}[];services:{id:string;name:string}[]}){
  const [branchId,setBranch]=useState('');
  const [serviceId,setService]=useState('');
  const [label,setLabel]=useState('');
  const [calculation,setCalculation]=useState<'percentage'|'fixed'>('percentage');
  const [rate,setRate]=useState('10');
  const [from,setFrom]=useState(new Date().toISOString().slice(0,10));
  const [to,setTo]=useState('');
  const [busy,setBusy]=useState(false);
  const router=useRouter();const {toast}=useToast();
  async function save(){
    setBusy(true);
    const r=await fetch('/api/v1/admin/commission-rules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({branchId:branchId||null,serviceId:serviceId||null,label,calculation,rate:Number(rate),effectiveFrom:from,effectiveTo:to||null})});
    const j=await r.json().catch(()=>({}));setBusy(false);
    if(!r.ok){toast(j.error?.message??'Could not save commission rule.','error');return;}
    toast('Commission rule saved. Staff have been notified.');setLabel('');router.refresh();
  }
  return <section className="card space-y-3">
    <h2 className="font-semibold">Create commission rule</h2>
    <label className="block text-sm">Rule name<input className="field mt-1" value={label} onChange={e=>setLabel(e.target.value)} maxLength={100} placeholder="e.g. Standard service commission"/></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Branch<select className="field mt-1" value={branchId} onChange={e=>{setBranch(e.target.value);setService('')}}><option value="">All branches</option>{branches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm">Service<select className="field mt-1" value={serviceId} onChange={e=>setService(e.target.value)}><option value="">All services</option>{services.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm">Calculation<select className="field mt-1" value={calculation} onChange={e=>setCalculation(e.target.value as any)}><option value="percentage">Percentage of service price</option><option value="fixed">Fixed KES per completed service</option></select></label>
      <label className="text-sm">{calculation==='percentage'?'Percentage (%)':'Fixed amount (KES)'}<input className="field mt-1" type="number" min="0" max={calculation==='percentage'?100:100000} step="0.01" value={rate} onChange={e=>setRate(e.target.value)}/></label>
      <label className="text-sm">Effective from<input className="field mt-1" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label className="text-sm">Effective until (optional)<input className="field mt-1" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    <p className="text-xs text-muted">The most specific active rule (service + branch) is applied when a paid appointment is completed. Existing ledger entries are not recalculated if a rule is later edited.</p>
    <button className="btn" type="button" disabled={busy||label.trim().length<3||Number(rate)<0} onClick={save}>{busy?'Saving…':'Save commission rule'}</button>
  </section>;
}
