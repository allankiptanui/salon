'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

type BreakRow = {
  id: string; staff_id: string; branch_id: string; time_entry_id: string;
  started_at: string; ended_at: string | null; planned_minutes: number; expected_end_at: string | null;
};
type ReturnRequest = {
  id: string; staff_id: string; branch_id: string; break_id: string;
  requested_by: string; request_type: string; reason: string; reason_code: string; status: string; created_at: string;
};
type ExtensionRequest = { id:string; staff_id:string; branch_id:string; time_entry_id:string; break_id:string; request_kind:'extension'|'emergency_exception'; request_minutes:number; reviewer_role:'receptionist'|'manager'; reason:string; emergency_impossibility_reason:string|null; status:string; requested_at:string; review_note:string|null; };
type CorrectionRequest = {
  id: string; staff_id: string; branch_id: string; break_id: string;
  original_ended_at: string | null; proposed_ended_at: string; reason: string;
  status: string; requested_at: string; review_note: string | null; escalated_at: string | null; escalation_reason_code: string | null;
};

function dateTimeLocalNow() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function when(value: string | null) {
  return value ? new Date(value).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }) : 'Not recorded';
}

export function BreakWorkflowPanel({
  role, timeEntryId, readyForBookingsAt, breaks, returnRequests, correctionRequests, extensionRequests, staffNames
}: {
  role: string; timeEntryId: string | null; readyForBookingsAt: string | null;
  breaks: BreakRow[]; returnRequests: ReturnRequest[]; correctionRequests: CorrectionRequest[]; extensionRequests: ExtensionRequest[]; staffNames: Record<string, string | null>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [proposedTimes, setProposedTimes] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [requestTypes, setRequestTypes] = useState<Record<string, 'customer' | 'urgent'>>({});
  const [requestReasons, setRequestReasons] = useState<Record<string, string>>({});
  const [escalationReasons, setEscalationReasons] = useState<Record<string, string>>({});
  const [extensionMinutes, setExtensionMinutes] = useState<Record<string, '20'|'40'>>({});
  const [extensionReasons, setExtensionReasons] = useState<Record<string, string>>({});
  const [emergencyReasons, setEmergencyReasons] = useState<Record<string, string>>({});
  const [emergencyImpossibilityReasons, setEmergencyImpossibilityReasons] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  const router = useRouter();
  const { toast } = useToast();
  const isStaff = role === 'staff';
  const canRequestReturn = role === 'receptionist' || role === 'manager';
  const activeBreaks = breaks.filter(item => !item.ended_at);
  const completedBreaks = breaks.filter(item => !!item.ended_at);
  const pendingCorrections = correctionRequests.filter(item => item.status === 'pending');
  const reviewableCorrections = pendingCorrections.filter(item => role === 'receptionist' ? !item.escalated_at : role === 'manager' ? !!item.escalated_at : false);
  useEffect(() => {
    if (!activeBreaks.length) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    const refresh = window.setInterval(() => router.refresh(), 15_000);
    return () => { window.clearInterval(timer); window.clearInterval(refresh); };
  }, [activeBreaks.length, router]);
  const ownPendingReturnRequests = returnRequests.filter(item => item.status === 'pending');

  async function submit(key: string, payload: Record<string, unknown>, success: string) {
    if (busy) return;
    setBusy(key);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'The break workflow action could not be completed.', 'error');
        return;
      }
      toast(result.data?.status === 'expired' ? 'The return request expired because the break ended before you responded.' : success);
      router.refresh();
    } catch {
      toast('Network error. Refresh Workforce before retrying.', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card mt-6 space-y-4">
      <div>
        <h2 className="font-semibold">Break coordination</h2>
        <p className="mt-1 text-xs text-muted">A return request never ends a break. The stylist ends the break and separately confirms readiness for bookings.</p>
      </div>

      {isStaff && <>
        {ownPendingReturnRequests.map(request => (
          <article key={request.id} className="rounded-xl border border-line bg-panel p-3">
            <p className="font-medium">{request.request_type === 'urgent' ? 'Urgent manager request' : 'Customer return request'}</p>
            <p className="mt-1 text-sm text-muted">{request.reason}</p>
            <p className="mt-1 text-xs text-muted">Requested {when(request.created_at)} · Your break remains active until you end it.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn" type="button" disabled={!!busy} onClick={() => submit(request.id, { action: 'break_return_response', requestId: request.id, decision: 'accepted' }, 'Return request accepted. End your break yourself when ready.')}>Accept</button>
              <button className="btn-ghost" type="button" disabled={!!busy} onClick={() => submit(request.id, { action: 'break_return_response', requestId: request.id, decision: 'declined' }, 'Return request declined.')}>Decline</button>
            </div>
          </article>
        ))}
        {returnRequests.filter(request => request.status !== 'pending').slice(0, 5).map(request => (
          <p key={request.id} className="text-xs text-muted">Previous {request.request_type === 'urgent' ? 'urgent' : 'customer'} return request · {request.status.replaceAll('_',' ')} · {when(request.created_at)}</p>
        ))}
        {timeEntryId && !activeBreaks.length && completedBreaks.length > 0 && !readyForBookingsAt && (
          <div className="rounded-xl border border-line bg-panel p-3">
            <p className="font-medium">Break ended — confirm you are ready</p>
            <p className="mt-1 text-sm text-muted">New booking slots remain blocked until you confirm that you are ready to receive customers.</p>
            <button className="btn mt-3" type="button" disabled={!!busy} onClick={() => submit(timeEntryId, { action: 'break_ready', timeEntryId }, 'You are now marked ready for bookings.')}>Confirm ready for bookings</button>
          </div>
        )}
        {!readyForBookingsAt && timeEntryId && activeBreaks.length > 0 && (
          <p className="text-xs text-muted">Your break is active. End it using Shift time recording; then return here to confirm booking readiness.</p>
        )}
        {breaks.map(item => {
          const value = proposedTimes[item.id] ?? dateTimeLocalNow();
          const reason = reasons[item.id] ?? '';
          const latestRequest = correctionRequests.find(row => row.break_id === item.id);
          const request = latestRequest?.status === 'pending' ? latestRequest : null;
          return (
            <article key={item.id} className="rounded-xl border border-line p-3">
              <p className="font-medium">{item.planned_minutes}-minute planned break · {item.ended_at ? 'Completed' : 'End time not recorded'}</p>
              <p className="mt-1 text-xs text-muted">Started {when(item.started_at)} · Ended {when(item.ended_at)}</p>
              {!item.ended_at && <div className="mt-3 rounded-xl border border-line bg-panel p-3">
                <p className="text-sm font-medium">Break timer · {Math.max(0,Math.ceil(((item.expected_end_at ? new Date(item.expected_end_at).getTime() : new Date(item.started_at).getTime()+item.planned_minutes*60_000)-now)/60_000))} min remaining</p>
                <p className="mt-1 text-xs text-muted">{now >= (item.expected_end_at ? new Date(item.expected_end_at).getTime() : new Date(item.started_at).getTime()+item.planned_minutes*60_000) ? 'Planned break time has ended. Request an extension for additional time; your break remains active until you end it.' : 'You may return early at any time by ending your break.'}</p>
                {extensionRequests.some(row=>row.break_id===item.id&&row.status==='pending') ? <p className="mt-2 text-sm text-warning">A break extension request is awaiting {extensionRequests.find(row=>row.break_id===item.id&&row.status==='pending')?.reviewer_role} approval.</p> : <div className="mt-2 grid gap-2 sm:grid-cols-[auto_1fr_auto]">
                  <label className="text-xs text-muted">Additional time
                    <select className="field mt-1" value={extensionMinutes[item.id]??'20'} onChange={event=>setExtensionMinutes(prev=>({...prev,[item.id]:event.target.value as '20'|'40'}))}><option value="20">20 minutes</option><option value="40">40 minutes</option></select>
                  </label>
                  <label className="text-xs text-muted">Reason
                    <input className="field mt-1" value={extensionReasons[item.id]??''} maxLength={500} onChange={event=>setExtensionReasons(prev=>({...prev,[item.id]:event.target.value}))} placeholder="Why is more break time needed?"/>
                  </label>
                  <button className="btn self-end" type="button" disabled={!!busy||(extensionReasons[item.id]??'').trim().length<8} onClick={()=>submit(item.id,{action:'break_extension_request',breakId:item.id,minutes:Number(extensionMinutes[item.id]??'20'),reason:extensionReasons[item.id]},'Break extension request sent for approval.')}>{now >= (item.expected_end_at ? new Date(item.expected_end_at).getTime() : new Date(item.started_at).getTime()+item.planned_minutes*60_000) ? 'Request break' : 'Request extension'}</button>
                </div>}
              </div>}
              {!!item.ended_at && (() => {
                const totalActual = breaks.filter(row=>row.time_entry_id===item.time_entry_id&&row.ended_at).reduce((sum,row)=>sum+Math.max(0,(new Date(row.ended_at!).getTime()-new Date(row.started_at).getTime())/60_000),0);
                return totalActual>60 ? <div className="mt-3 rounded-xl border border-warning/30 bg-warning/5 p-3">
                  <p className="text-sm font-medium">Emergency exception review</p>
                  <p className="mt-1 text-xs text-muted">Recorded break absence exceeded 60 minutes. Use this only when prior manager approval was genuinely impossible. Actual time above the 40-minute paid allowance remains unpaid.</p>
                  {extensionRequests.some(row=>row.time_entry_id===item.time_entry_id&&row.request_kind==='emergency_exception') ? <p className="mt-2 text-xs text-muted">Emergency exception submitted or reviewed.</p> : <div className="mt-2 space-y-2">
                    <input className="field" value={emergencyReasons[item.id]??''} maxLength={500} onChange={event=>setEmergencyReasons(prev=>({...prev,[item.id]:event.target.value}))} placeholder="Reason for the overrun"/>
                    <textarea className="field" value={emergencyImpossibilityReasons[item.id]??''} maxLength={1000} onChange={event=>setEmergencyImpossibilityReasons(prev=>({...prev,[item.id]:event.target.value}))} placeholder="Explain why prior manager approval was genuinely impossible (minimum 30 characters)"/>
                    <button className="btn-ghost" type="button" disabled={!!busy||(emergencyReasons[item.id]??'').trim().length<8||(emergencyImpossibilityReasons[item.id]??'').trim().length<30} onClick={()=>submit(item.id,{action:'break_emergency_exception',breakId:item.id,reason:emergencyReasons[item.id],emergencyImpossibilityReason:emergencyImpossibilityReasons[item.id]},'Emergency exception submitted to the manager for audit review.')}>Submit emergency exception</button>
                  </div>}
                </div> : null;
              })()}
              {request ? <p className="mt-2 text-sm text-warning">Correction awaiting branch review · Proposed end {when(request.proposed_ended_at)}</p> : (
                <>
                {latestRequest && <p className="mt-2 text-xs text-muted">Previous correction: {latestRequest.status}{latestRequest.review_note ? ` · ${latestRequest.review_note}` : ''}</p>}
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <label className="text-xs text-muted">Correct break end time
                    <input className="field mt-1" type="datetime-local" value={value} onChange={event => setProposedTimes(prev => ({ ...prev, [item.id]: event.target.value }))}/>
                  </label>
                  <label className="text-xs text-muted">Reason
                    <input className="field mt-1" value={reason} maxLength={500} onChange={event => setReasons(prev => ({ ...prev, [item.id]: event.target.value }))} placeholder="Explain the missed or incorrect punch"/>
                  </label>
                  <button className="btn-ghost self-end" type="button" disabled={!!busy || reason.trim().length < 8 || !value} onClick={() => submit(item.id, { action: 'break_correction_request', breakId: item.id, proposedEndedAt: new Date(value).toISOString(), reason }, 'Break correction submitted for branch review.')}>Request correction</button>
                </div>
                </>
              )}
            </article>
          );
        })}
      </>}

      {canRequestReturn && <>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Stylists currently on break</h3>
          {!activeBreaks.length ? <p className="text-sm text-muted">There are no active breaks in the selected branch scope.</p> : activeBreaks.map(item => (
            <article key={item.id} className="rounded-xl border border-line p-3">
              <p className="font-medium">{staffNames[item.staff_id] ?? 'Stylist'} · {item.planned_minutes}-minute break</p>
              <p className="mt-1 text-xs text-muted">Started {when(item.started_at)}</p>
              <label className="mt-3 block text-xs text-muted">Request type
                <select className="field mt-1" value={requestTypes[item.id] ?? 'customer'} onChange={event => { const next = event.target.value as 'customer' | 'urgent'; setRequestTypes(prev => ({ ...prev, [item.id]: next })); setRequestReasons(prev => ({ ...prev, [item.id]: next === 'urgent' ? 'urgent_staffing_need' : 'customer_waiting' })); }}>
                  <option value="customer">Customer waiting</option>
                  {role === 'manager' && <option value="urgent">Urgent manager request</option>}
                </select>
              </label>
              <label className="mt-2 block text-xs text-muted">Reason for return request
                <select className="field mt-1" value={requestReasons[item.id] ?? (requestTypes[item.id] === 'urgent' ? 'urgent_staffing_need' : 'customer_waiting')} onChange={event => setRequestReasons(prev => ({ ...prev, [item.id]: event.target.value }))}>
                  {(requestTypes[item.id] ?? 'customer') === 'customer' ? <>
                    <option value="customer_waiting">Customer is waiting</option>
                    <option value="walk_in_waiting">Walk-in customer is waiting</option>
                    <option value="appointment_arrived">A booked customer has arrived</option>
                    <option value="queue_backlog">Customer queue is building up</option>
                    <option value="service_recovery">Service recovery is required</option>
                  </> : <>
                    <option value="urgent_staffing_need">Urgent staffing cover is required</option>
                    <option value="operational_emergency">Operational emergency</option>
                  </>}
                </select>
              </label>
              <button className="btn mt-3" type="button" disabled={!!busy} onClick={() => submit(item.id, { action: 'break_return_request', breakId: item.id, branchId: item.branch_id, requestType: requestTypes[item.id] ?? 'customer', reasonCode: requestReasons[item.id] ?? ((requestTypes[item.id] ?? 'customer') === 'urgent' ? 'urgent_staffing_need' : 'customer_waiting') }, 'Return request sent to the stylist. The break has not been changed.')}>Send return request</button>
            </article>
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Recent return requests</h3>
          {!returnRequests.length ? <p className="text-sm text-muted">No return requests have been sent.</p> : returnRequests.slice(0, 10).map(request => (
            <p key={request.id} className="text-xs text-muted">{staffNames[request.staff_id] ?? 'Stylist'} · {request.request_type === 'urgent' ? 'Urgent' : 'Customer'} request · {request.status.replaceAll('_',' ')} · {when(request.created_at)}</p>
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Break extensions and emergency exceptions</h3>
          {extensionRequests.filter(item=>item.status==='pending'&&item.reviewer_role===role).length===0 ? <p className="text-sm text-muted">No break extension or emergency exception requests are awaiting your review.</p> : extensionRequests.filter(item=>item.status==='pending'&&item.reviewer_role===role).map(item=>(
            <article key={item.id} className="rounded-xl border border-line p-3">
              <p className="font-medium">{staffNames[item.staff_id]??'Stylist'} · {item.request_kind==='emergency_exception'?'Emergency exception':'Additional '+item.request_minutes+' minutes'}</p>
              <p className="mt-1 text-sm text-muted">{item.reason}</p>
              {item.emergency_impossibility_reason&&<p className="mt-1 text-sm text-warning">Why prior approval was impossible: {item.emergency_impossibility_reason}</p>}
              <p className="mt-1 text-xs text-muted">Requested {when(item.requested_at)} · {item.reviewer_role} review</p>
              <label className="mt-2 block text-xs text-muted">Review note
                <input className="field mt-1" value={notes[item.id]??''} maxLength={500} onChange={event=>setNotes(prev=>({...prev,[item.id]:event.target.value}))} placeholder="Required when rejecting"/>
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn" type="button" disabled={!!busy} onClick={()=>submit(item.id,{action:'break_extension_review',requestId:item.id,decision:'approved',note:notes[item.id]??''},item.request_kind==='emergency_exception'?'Emergency exception approved and audited.':'Break extension approved; timer extended.')}>Approve</button>
                <button className="btn-ghost" type="button" disabled={!!busy||(notes[item.id]??'').trim().length<8} onClick={()=>submit(item.id,{action:'break_extension_review',requestId:item.id,decision:'rejected',note:notes[item.id]},'Break request rejected.')}>Reject</button>
              </div>
            </article>
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Break corrections awaiting review</h3>
          {!pendingCorrections.length ? <p className="text-sm text-muted">No pending break corrections.</p> : !reviewableCorrections.length ? <p className="text-sm text-muted">{role === 'manager' ? 'No corrections have been escalated to the manager.' : 'No un-escalated corrections are awaiting receptionist review.'}</p> : reviewableCorrections.map(item => (
            <article key={item.id} className="rounded-xl border border-line p-3">
              <p className="font-medium">{staffNames[item.staff_id] ?? 'Stylist'} · Break timestamp correction</p>
              <p className="mt-1 text-sm text-muted">{item.reason}</p>
              {item.escalated_at && <p className="mt-1 text-xs text-warning">Escalated to manager · {item.escalation_reason_code?.replaceAll('_',' ')}</p>}
              <p className="mt-1 text-xs text-muted">Original end: {when(item.original_ended_at)} · Proposed end: {when(item.proposed_ended_at)}</p>
              <label className="mt-2 block text-xs text-muted">Review note
                <input className="field mt-1" value={notes[item.id] ?? ''} maxLength={500} onChange={event => setNotes(prev => ({ ...prev, [item.id]: event.target.value }))} placeholder="Required when rejecting"/>
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn" type="button" disabled={!!busy} onClick={() => submit(item.id, { action: 'break_correction_review', requestId: item.id, decision: 'approved', note: notes[item.id] ?? '' }, 'Break correction approved and shift break totals recalculated.')}>Approve</button>
                <button className="btn-ghost" type="button" disabled={!!busy || (notes[item.id] ?? '').trim().length < 8} onClick={() => submit(item.id, { action: 'break_correction_review', requestId: item.id, decision: 'rejected', note: notes[item.id] }, 'Break correction rejected.')}>Reject</button>
                {role === 'receptionist' && <div className="basis-full rounded-lg border border-line p-2">
                  <label className="block text-xs text-muted">Escalation reason
                    <select className="field mt-1" value={escalationReasons[item.id] ?? 'receptionist_unavailable'} onChange={event => setEscalationReasons(prev => ({ ...prev, [item.id]: event.target.value }))}>
                      <option value="receptionist_unavailable">Manager review needed / receptionist unavailable</option>
                      <option value="evidence_requires_manager">Evidence requires manager review</option>
                      <option value="staff_dispute">Stylist disputes the recorded facts</option>
                      <option value="exceptional_case">Exceptional case</option>
                    </select>
                  </label>
                  <button className="btn-ghost mt-2" type="button" disabled={!!busy} onClick={() => submit(item.id, { action: 'break_correction_escalate', requestId: item.id, reasonCode: escalationReasons[item.id] ?? 'receptionist_unavailable' }, 'Correction escalated to the branch manager.')}>Escalate to manager</button>
                </div>}
              </div>
            </article>
          ))}
        </div>
      </>}
    </section>
  );
}
