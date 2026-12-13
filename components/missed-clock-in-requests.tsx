'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';

export function MissedClockInRequestForm(){
 const [open,setOpen]=useState(false),[clockIn,setClockIn]=useState(''),[clockOut,setClockOut]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function submit(){
  if(busy||!clockIn||reason.trim().length<8)return;
  setBusy(true);
  try{
   const response=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    action:'missed_clock_in_request',clockInAt:new Date(clockIn).toISOString(),clockOutAt:clockOut?new Date(clockOut).toISOString():null,reason:reason.trim()
   })});
   const result=await response.json().catch(()=>({}));
   if(!response.ok){toast(result.error?.message??'Could not submit missed clock-in request.','error');return;}
   toast('Missed clock-in submitted for manager verification.');setOpen(false);setClockIn('');setClockOut('');setReason('');router.refresh();
  }catch{toast('Network error. Refresh before retrying.','error');}
  finally{setBusy(false);}
 }
 return <div className="card mt-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-medium">Forgot to clock in?</p><p className="text-sm text-muted">Report the actual start time. A manager must verify it before it enters attendance.</p></div>
   <button type="button" className="btn-ghost btn-sm" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'Close':'Report missed clock-in'}</button></div>
  {open&&<div className="mt-3 grid gap-3 md:grid-cols-2">
   <label className="text-xs text-muted">Actual clock-in time<input type="datetime-local" className="field mt-1" value={clockIn} onChange={e=>setClockIn(e.target.value)}/></label>
   <label className="text-xs text-muted">Actual clock-out time (leave blank if still working)<input type="datetime-local" className="field mt-1" value={clockOut} onChange={e=>setClockOut(e.target.value)}/></label>
   <label className="text-xs text-muted md:col-span-2">Explanation (at least 8 characters)<textarea className="field mt-1 !min-h-20" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain why the clock-in was missed and how the time can be verified"/></label>
   <div className="md:col-span-2"><button type="button" className="btn btn-sm" disabled={busy||!clockIn||reason.trim().length<8} onClick={submit}>{busy?'Submitting…':'Submit for verification'}</button><p className="mt-2 text-xs text-muted">Requests are limited to the previous seven days. Do not submit an estimated time.</p></div>
  </div>}
 </div>;
}

export function MissedClockInReviewActions({requestId}:{requestId:string}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function review(decision:'approved'|'rejected'){
  if(busy||(decision==='rejected'&&note.trim().length<8))return;
  setBusy(true);
  try{
   const response=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'missed_clock_in_review',requestId,decision,note:note.trim()})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok){toast(result.error?.message??'Could not review request.','error');return;}
   toast(decision==='approved'?'Verified attendance entry created.':'Missed clock-in request declined.');router.refresh();
  }catch{toast('Network error. Refresh before retrying.','error');}
  finally{setBusy(false);}
 }
 return <div className="mt-3 space-y-2">
  <label className="block text-xs text-muted">Review note (required when declining)<textarea className="field mt-1 !min-h-12" maxLength={500} value={note} onChange={e=>setNote(e.target.value)} placeholder="Record verification details or reason for declining"/></label>
  <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-sm" disabled={busy} onClick={()=>review('approved')}>{busy?'Saving…':'Verify and create attendance'}</button><button type="button" className="btn-ghost btn-sm" disabled={busy||note.trim().length<8} onClick={()=>review('rejected')}>Decline</button></div>
 </div>;
}
