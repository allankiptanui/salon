'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function CustomerCashTipForm({ appointmentId }: { appointmentId:string }) {
  const [amount,setAmount]=useState('100');
  const [busy,setBusy]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const idempotencyKey=useRef<string|null>(null);
  const router=useRouter();
  const {toast}=useToast();
  async function submit(){
    setBusy(true);
    idempotencyKey.current ??= crypto.randomUUID();
    const r=await fetch('/api/v1/salon/customer/tips',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({appointmentId,amount:Number(amount),idempotencyKey:idempotencyKey.current})});
    const j=await r.json().catch(()=>({}));
    setBusy(false);
    if(!r.ok){toast(j.error?.message??'Could not record the tip.','error');return;}
    setSubmitted(true);
    toast('Cash tip reported. The salon will reconcile it.');
    router.refresh();
  }
  if(submitted) return <p className="mt-3 text-xs text-muted">Cash tip reported · awaiting salon reconciliation</p>;
  return <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
    <label className="text-xs text-muted">Cash tip (KES)<input className="field mt-1 !w-28" type="number" min="1" max="100000" step="1" value={amount} onChange={e=>setAmount(e.target.value)} /></label>
    <button type="button" className="btn-ghost btn-sm" disabled={busy||!Number.isInteger(Number(amount))||Number(amount)<1} onClick={submit}>{busy?'Saving…':'Report cash tip'}</button>
    <p className="w-full text-xs text-muted">This records a cash tip you already gave. It is not a card/M-Pesa charge and remains pending until reconciled.</p>
  </div>;
}
