'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function StaffClockControls({ openShiftId, breakStartedAt }: { openShiftId: string | null; breakStartedAt: string | null }) {
  const [busy,setBusy]=useState(false);
  const open=!!openShiftId;
  const breakOpen=!!breakStartedAt;
  const [minutes,setMinutes]=useState('60');
  const [reason,setReason]=useState('');
  const router=useRouter();
  const {toast}=useToast();

  async function send(action: 'clock_in'|'clock_out'|'break_start'|'break_end') {
    if(busy)return;
    setBusy(true);
    try {
      const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){toast(j.error?.message ?? 'Could not record your time.','error');return;}
      toast(action==='clock_in'?'Shift started.':action==='clock_out'?'Shift clock-out recorded.':action==='break_start'?'Break started.':'Break ended and recorded.');
      router.refresh();
    } catch {
      toast('Network error. Your time record was not confirmed; refresh before retrying.','error');
    } finally {
      setBusy(false);
    }
  }

  async function requestOvertime() {
    if(busy||!openShiftId)return;
    setBusy(true);
    try {
      const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'overtime_request',minutes:Number(minutes),reason,timeEntryId:openShiftId})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){toast(j.error?.message ?? 'Could not submit overtime request.','error');return;}
      setReason('');
      toast('Overtime request sent to your manager.');
      router.refresh();
    } catch {
      toast('Network error. The overtime request was not confirmed; check the workforce page before retrying.','error');
    } finally {
      setBusy(false);
    }
  }

  return <section className="card mt-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-semibold">Shift time recording</p><p className="text-xs text-muted">Record actual arrival and departure. If you miss a punch, notify your manager; the audited correction screen is a follow-up enhancement.</p></div>
      <span className={open?'text-ok':'text-muted'}>{open?'Shift in progress':'No open shift'}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn" disabled={busy||(open&&breakOpen)} onClick={()=>send(open?'clock_out':'clock_in')}>{busy?'Saving…':open?'Clock out':'Clock in'}</button>
      {open&&<button type="button" className="btn-ghost" disabled={busy} onClick={()=>send(breakOpen?'break_end':'break_start')}>{breakOpen?'End break':'Start break'}</button>}
    </div>
    {breakOpen&&<p className="text-xs text-muted">Your break is currently running. End it before clocking out.</p>}
    <div className="border-t border-line pt-4">
      <p className="font-medium text-sm">Request overtime approval</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[130px_1fr_auto]">
        <label className="text-xs text-muted">Minutes<select className="field mt-1" value={minutes} onChange={e=>setMinutes(e.target.value)}><option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option><option value="180">3 hours</option><option value="240">4 hours</option></select></label>
        <label className="text-xs text-muted">Reason<textarea className="field mt-1 !min-h-10" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain why extra time is required" /></label>
        <button type="button" className="btn-ghost self-end" disabled={busy||!openShiftId||reason.trim().length<8} onClick={requestOvertime}>Submit</button>
      </div>
      <p className="text-xs text-muted">Submit the request while your shift is open. Actual overtime is calculated from the scheduled finish and clock-out time; extra time beyond an approved request is escalated for admin review.</p>
    </div>
  </section>;
}
