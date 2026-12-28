'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
export function RewardRedemptionAction({id,status,role}:{id:string;status:string;role:string}){
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function run(action:'approve'|'redeem'|'reject'){
  const reason=action==='reject'?(window.prompt('Reason for rejection?')??''):'';
  if(action==='reject'&&reason.trim().length<4){toast('Provide a rejection reason.','error');return;}
  setBusy(true);const r=await fetch('/api/v1/salon/rewards/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,reason})});const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not update redemption.','error');return;}
  toast('Redemption updated and customer notified.');router.refresh();
 }
 return <div className="flex gap-2">{status==='requested'&&<><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>run('approve')}>Approve</button><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>run('reject')}>Reject</button></>}{status==='approved'&&<button className="btn-ghost btn-sm" disabled={busy} onClick={()=>run('redeem')}>Mark collected</button>}</div>;
}
