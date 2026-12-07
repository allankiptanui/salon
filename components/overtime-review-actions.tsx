'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function OvertimeReviewActions({ id }: { id:string }) {
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  const {toast}=useToast();
  async function decide(decision:'approved'|'rejected'){
    if(busy)return;
    const entered=window.prompt(decision==='approved'?'Approval note (optional):':'Reason for rejection:');
    if(entered===null)return;
    const note=entered;
    if(decision==='rejected'&&note.trim().length<4){toast('Please provide a rejection reason.','error');return;}
    setBusy(true);
    try{
      const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'overtime_review',requestId:id,decision,note})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){toast(j.error?.message??'Could not update overtime request.','error');return;}
      toast(j.data?.status==='needs_admin_approval'?'Escalated for admin approval.':'Overtime request updated.');
      router.refresh();
    }catch{
      toast('Network error. Refresh the workforce page before retrying.','error');
    }finally{
      setBusy(false);
    }
  }
  return <div className="flex gap-2"><button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('approved')}>Approve</button><button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={()=>decide('rejected')}>Reject</button></div>;
}
