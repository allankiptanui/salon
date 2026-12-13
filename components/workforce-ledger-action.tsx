'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function WorkforceLedgerAction({id,kind,action}:{id:string;kind:'tip'|'commission';action:'reconcile'|'payout'|'approve'|'paid'}){
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function run(){
  if(busy)return;
  setBusy(true);
  const payload=kind==='tip'?{action:action==='reconcile'?'tip_reconcile':'tip_payout',tipId:id}:{action:action==='approve'?'commission_approve':'commission_paid',commissionId:id};
  try{
   const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){toast(j.error?.message??'Could not update ledger.','error');return;}
   toast('Ledger updated and staff notified.');router.refresh();
  }catch{
   toast('Network error. Refresh the workforce page before retrying.','error');
  }finally{
   setBusy(false);
  }
 }
 return <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={run}>{busy?'Saving…':action==='reconcile'?'Reconcile':action==='payout'?'Mark paid out':action==='approve'?'Approve':'Mark paid'}</button>;
}
