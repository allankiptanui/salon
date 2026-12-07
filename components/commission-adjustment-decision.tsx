'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
export function CommissionAdjustmentDecision({id,status}:{id:string;status:'pending'|'approved'}){
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function decide(decision:'approved'|'rejected'|'paid'){
  setBusy(true);const r=await fetch('/api/v1/salon/commissions/adjustments',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({adjustmentId:id,decision})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not update adjustment.','error');return;}
  toast('Commission adjustment updated.');router.refresh();
 }
 return <div className="flex gap-1">{status==='pending'?<><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('approved')}>Approve</button><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('rejected')}>Reject</button></>:<button className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('paid')}>Mark paid</button>}</div>;
}
