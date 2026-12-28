'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

function localInput(value:string|null){
  if(!value)return '';
  const d=new Date(value);
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function AttendanceCorrectionRequestForm({entryId,clockInAt,clockOutAt}:{entryId:string;clockInAt:string;clockOutAt:string|null}){
  const [open,setOpen]=useState(false);
  const [clockIn,setClockIn]=useState(localInput(clockInAt));
  const [clockOut,setClockOut]=useState(localInput(clockOutAt));
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const router=useRouter();const {toast}=useToast();
  async function submit(){
    if(busy||!clockIn||!clockOut||reason.trim().length<8)return;
    setBusy(true);
    try{
      const response=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action:'attendance_correction_request',entryId,clockInAt:new Date(clockIn).toISOString(),clockOutAt:new Date(clockOut).toISOString(),reason:reason.trim()
      })});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){toast(result.error?.message??'Could not submit correction request.','error');return;}
      toast('Correction request submitted for manager review.');
      setOpen(false);setReason('');router.refresh();
    }catch{toast('Network error. Refresh the workforce page before retrying.','error');}
    finally{setBusy(false);}
  }
  return <div className="min-w-36">
    <button type="button" className="btn-ghost btn-sm" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close request':'Request correction'}</button>
    {open&&<div className="mt-2 w-full min-w-64 space-y-2 rounded-xl border border-line bg-panel p-3">
      <label className="block text-xs text-muted">Actual clock-in<input type="datetime-local" className="field mt-1" value={clockIn} onChange={e=>setClockIn(e.target.value)}/></label>
      <label className="block text-xs text-muted">Actual clock-out<input type="datetime-local" className="field mt-1" value={clockOut} onChange={e=>setClockOut(e.target.value)}/></label>
      <label className="block text-xs text-muted">Reason (at least 8 characters)<textarea className="field mt-1 !min-h-16" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="For example, forgot to clock out after closing"/></label>
      <button type="button" className="btn btn-sm" disabled={busy||!clockIn||!clockOut||reason.trim().length<8} onClick={submit}>{busy?'Submitting…':'Submit for review'}</button>
    </div>}
  </div>;
}

export function AttendanceCorrectionReviewActions({requestId}:{requestId:string}){
  const [decision,setDecision]=useState<'approved'|'rejected'|null>(null);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const router=useRouter();const {toast}=useToast();
  async function review(next:'approved'|'rejected'){
    if(busy||(next==='rejected'&&note.trim().length<8))return;
    setBusy(true);
    try{
      const response=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action:'attendance_correction_review',requestId,decision:next,note:note.trim()
      })});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){toast(result.error?.message??'Could not review correction request.','error');return;}
      toast(next==='approved'?'Attendance correction approved and applied.':'Attendance correction declined.');
      router.refresh();
    }catch{toast('Network error. Refresh the workforce page before retrying.','error');}
    finally{setBusy(false);setDecision(null);}
  }
  return <div className="mt-3 space-y-2">
    <label className="block text-xs text-muted">Review note (required when declining)<textarea className="field mt-1 !min-h-12" maxLength={500} value={note} onChange={e=>setNote(e.target.value)} placeholder="Explain the decision"/></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-sm" disabled={busy} onClick={()=>review('approved')}>{busy?'Saving…':'Approve and apply'}</button>
      <button type="button" className="btn-ghost btn-sm" disabled={busy||note.trim().length<8} onClick={()=>review('rejected')}>Decline request</button>
    </div>
  </div>;
}
