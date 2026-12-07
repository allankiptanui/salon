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
    setBusy(true);
    const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
    const j=await r.json().catch(()=>({}));
    setBusy(false);
    if(!r.ok){toast(j.error?.message ?? 'Could not record your time.','error');return;}
    toast(action==='clock_in'?'Shift started.':action==='clock_out'?'Shift clock-out recorded.':action==='break_start'?'Break started.':'Break ended and recorded.');
    router.refresh();
  }

  async function requestOvertime() {
    setBusy(true);
    const r=await fetch('/api/v1/salon/workforce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'overtime_request',minutes:Number(minutes),reason,timeEntryId:openShiftId??undefined})});
    const j=await r.json().catch(()=>({}));
    setBusy(false);
    if(!r.ok){toast(j.error?.message ?? 'Could not submit overtime request.','error');return;}
    setReason('');
    toast('Overtime request sent to your manager.');
    router.refresh();
  }

  return <section className="card mt-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-semibold">Shift time recording</p><p className="text-xs text-muted">Record actual arrival and departure. Corrections require manager review.</p></div>
      <span className={open?'text-ok':'text-muted'}>{open?'Shift in progress':'No open shift'}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn" disabled={busy|| (open&&breakOpen)} onClick={()=>send(open?'clock_out':'clock_in')}>{busy?'Saving…':open?'Clock out':'Clock in'}</button>
      {open&&<button type="button" className="btn-ghost" disabled={busy} onClick={()=>send(breakOpen?'break_end':'break_start')}>{breakOpen?'End break':'Start break'}</button>}
    </div>
    {breakOpen&&<p className="text-xs text-muted">Your break is currently running. End it before clocking out.</p>}
    <div className="border-t border-line pt-4">
      <p className="font-medium text-sm">Request overtime approval</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[130px_1fr_auto]">
        <label className="text-xs text-muted">Minutes<select className="field mt-1" value={minutes} onChange={e=>setMinutes(e.target.value)}><option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option><option value="180">3 hours</option><option value="240">4 hours</option></select></label>
        <label className="text-xs text-muted">Reason<textarea className="field mt-1 !min-h-10" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain why extra time was required" /></label>
        <button type="button" className="btn-ghost self-end" disabled={busy||!openShiftId||reason.trim().length<8} onClick={requestOvertime}>Submit</button>
      </div>
      <p className="text-xs text-muted">Submit the request while your shift is open. The recorded clock-out time determines actual overtime; manager approval is still required.</p>
    </div>
  </section>;
}
