'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

type BreakRow = {
  id: string; staff_id: string; branch_id: string; time_entry_id: string;
  started_at: string; ended_at: string | null; planned_minutes: number;
};
type ReturnRequest = {
  id: string; staff_id: string; branch_id: string; break_id: string;
  requested_by: string; request_type: string; reason: string; status: string; created_at: string;
};
type CorrectionRequest = {
  id: string; staff_id: string; branch_id: string; break_id: string;
  original_ended_at: string | null; proposed_ended_at: string; reason: string;
  status: string; requested_at: string; review_note: string | null;
};

function dateTimeLocalNow() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function when(value: string | null) {
  return value ? new Date(value).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }) : 'Not recorded';
}

export function BreakWorkflowPanel({
  role, timeEntryId, readyForBookingsAt, breaks, returnRequests, correctionRequests, staffNames
}: {
  role: string; timeEntryId: string | null; readyForBookingsAt: string | null;
  breaks: BreakRow[]; returnRequests: ReturnRequest[]; correctionRequests: CorrectionRequest[]; staffNames: Record<string, string | null>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [proposedTimes, setProposedTimes] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [requestTypes, setRequestTypes] = useState<Record<string, 'customer' | 'urgent'>>({});
  const router = useRouter();
  const { toast } = useToast();
  const isStaff = role === 'staff';
  const canRequestReturn = role === 'receptionist' || role === 'manager';
  const activeBreaks = breaks.filter(item => !item.ended_at);
  const completedBreaks = breaks.filter(item => !!item.ended_at);
  const pendingCorrections = correctionRequests.filter(item => item.status === 'pending');
  useEffect(() => {
    if (!activeBreaks.length) return;
    const timer = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(timer);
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
                <select className="field mt-1" value={requestTypes[item.id] ?? 'customer'} onChange={event => setRequestTypes(prev => ({ ...prev, [item.id]: event.target.value as 'customer' | 'urgent' }))}>
                  <option value="customer">Customer waiting</option>
                  {role === 'manager' && <option value="urgent">Urgent manager request</option>}
                </select>
              </label>
              <label className="mt-2 block text-xs text-muted">Reason
                <input className="field mt-1" value={reasons[item.id] ?? ''} maxLength={500} onChange={event => setReasons(prev => ({ ...prev, [item.id]: event.target.value }))} placeholder="Explain why an early return is requested"/>
              </label>
              <button className="btn mt-3" type="button" disabled={!!busy || (reasons[item.id] ?? '').trim().length < 8} onClick={() => submit(item.id, { action: 'break_return_request', breakId: item.id, branchId: item.branch_id, requestType: requestTypes[item.id] ?? 'customer', reason: reasons[item.id] }, 'Return request sent to the stylist. The break has not been changed.')}>Send return request</button>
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
          <h3 className="text-sm font-semibold">Break corrections awaiting review</h3>
          {!pendingCorrections.length ? <p className="text-sm text-muted">No pending break corrections.</p> : pendingCorrections.map(item => (
            <article key={item.id} className="rounded-xl border border-line p-3">
              <p className="font-medium">{staffNames[item.staff_id] ?? 'Stylist'} · Break timestamp correction</p>
              <p className="mt-1 text-sm text-muted">{item.reason}</p>
              <p className="mt-1 text-xs text-muted">Original end: {when(item.original_ended_at)} · Proposed end: {when(item.proposed_ended_at)}</p>
              <label className="mt-2 block text-xs text-muted">Review note
                <input className="field mt-1" value={notes[item.id] ?? ''} maxLength={500} onChange={event => setNotes(prev => ({ ...prev, [item.id]: event.target.value }))} placeholder="Required when rejecting"/>
              </label>
              <div className="mt-3 flex gap-2">
                <button className="btn" type="button" disabled={!!busy} onClick={() => submit(item.id, { action: 'break_correction_review', requestId: item.id, decision: 'approved', note: notes[item.id] ?? '' }, 'Break correction approved and shift break totals recalculated.')}>Approve</button>
                <button className="btn-ghost" type="button" disabled={!!busy || (notes[item.id] ?? '').trim().length < 8} onClick={() => submit(item.id, { action: 'break_correction_review', requestId: item.id, decision: 'rejected', note: notes[item.id] }, 'Break correction rejected.')}>Reject</button>
              </div>
            </article>
          ))}
        </div>
      </>}
    </section>
  );
}
