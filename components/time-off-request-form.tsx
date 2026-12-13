'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function TimeOffRequestForm() {
  const [startDate,setStartDate]=useState('');
  const [endDate,setEndDate]=useState('');
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const router=useRouter();const {toast}=useToast();

  async function submit(){
    if(busy||!startDate||!endDate||reason.trim().length<8)return;
    setBusy(true);
    try{
      const response=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'time_off_request',startDate,endDate,reason:reason.trim()})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){toast(result.error?.message??'Could not submit time-off request.','error');return;}
      toast('Time-off request submitted for manager review.');
      setReason('');router.refresh();
    }catch{toast('Network error. Refresh before retrying.','error');}
    finally{setBusy(false);}
  }

  return <section className="card space-y-3">
    <div><p className="font-semibold">Request time off</p><p className="text-xs text-muted">Requests are reviewed by your manager. Approved leave blocks new bookings; existing appointments must be resolved before approval.</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs text-muted">First day<input type="date" className="field mt-1" min={new Date().toLocaleDateString('en-CA')} value={startDate} onChange={e=>setStartDate(e.target.value)}/></label>
      <label className="text-xs text-muted">Last day (inclusive)<input type="date" className="field mt-1" min={startDate||new Date().toLocaleDateString('en-CA')} value={endDate} onChange={e=>setEndDate(e.target.value)}/></label>
    </div>
    <label className="block text-xs text-muted">Reason<textarea className="field mt-1 !min-h-16" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Provide a reason for the request"/></label>
    <button type="button" className="btn" disabled={busy||!startDate||!endDate||endDate<startDate||reason.trim().length<8} onClick={submit}>{busy?'Submitting…':'Submit request'}</button>
  </section>;
}
