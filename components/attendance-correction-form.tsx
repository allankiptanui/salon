'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

function localInput(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
}

export function AttendanceCorrectionForm({entryId,clockInAt,clockOutAt}:{entryId:string;clockInAt:string;clockOutAt:string|null}) {
  const [open,setOpen]=useState(false);
  const [clockIn,setClockIn]=useState(localInput(clockInAt));
  const [clockOut,setClockOut]=useState(localInput(clockOutAt));
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  const {toast}=useToast();

  async function submit() {
    if(busy||!clockIn||!clockOut||reason.trim().length<8)return;
    setBusy(true);
    try {
      const response=await fetch('/api/v1/salon/workforce',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'attendance_correction',entryId,clockInAt:new Date(clockIn).toISOString(),clockOutAt:new Date(clockOut).toISOString(),reason:reason.trim()})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok){toast(result.error?.message??'Attendance correction failed.','error');return;}
      toast('Attendance corrected and audit record saved.');
      setOpen(false);setReason('');router.refresh();
    } catch {
      toast('Network error. Refresh the workforce page before retrying.','error');
    } finally {setBusy(false);}
  }

  return <div className="min-w-36">
    <button type="button" className="btn-ghost btn-sm" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close correction':'Correct punches'}</button>
    {open&&<div className="mt-2 w-full min-w-64 space-y-2 rounded-xl border border-line bg-panel p-3">
      <label className="block text-xs text-muted">Actual clock-in<input type="datetime-local" className="field mt-1" value={clockIn} onChange={e=>setClockIn(e.target.value)}/></label>
      <label className="block text-xs text-muted">Actual clock-out<input type="datetime-local" className="field mt-1" value={clockOut} onChange={e=>setClockOut(e.target.value)}/></label>
      <label className="block text-xs text-muted">Reason (required)<textarea className="field mt-1 !min-h-16" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain the missed punch or correction"/></label>
      <p className="text-xs text-muted">The staff member is notified. Previous values, corrected values, actor and reason are retained in the audit log.</p>
      <button type="button" className="btn btn-sm" disabled={busy||!clockIn||!clockOut||reason.trim().length<8} onClick={submit}>{busy?'Saving…':'Save audited correction'}</button>
    </div>}
  </div>;
}
