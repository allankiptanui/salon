'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function TimeOffReviewActions({id}:{id:string}) {
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const router=useRouter();const {toast}=useToast();
  async function decide(decision:'approved'|'rejected'){
    if(busy)return;setBusy(true);
    try{
      const response=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'time_off_review',requestId:id,decision,note})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){toast(result.error?.message??'Could not review time-off request.','error');return;}
      toast(decision==='approved'?'Time off approved. New bookings are blocked for the requested period.':'Time-off request declined.');
      router.refresh();
    }catch{toast('Network error. Refresh before retrying.','error');}
    finally{setBusy(false);}
  }
  return <div className="mt-3 flex flex-wrap items-end gap-2">
    <label className="min-w-48 flex-1 text-xs text-muted">Review note (optional)<input className="field mt-1" maxLength={500} value={note} onChange={e=>setNote(e.target.value)} placeholder="Explain the decision"/></label>
    <button type="button" className="btn btn-sm" disabled={busy} onClick={()=>decide('approved')}>{busy?'Saving…':'Approve'}</button>
    <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('rejected')}>Decline</button>
  </div>;
}
