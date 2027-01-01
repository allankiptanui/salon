'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

type OvertimeRequest = {
  id: string;
  status: string;
  created_at: string;
  overtime_started_at: string | null;
  overtime_ended_at: string | null;
  actual_minutes: number | null;
  requested_minutes: number;
};

function durationLabel(totalMinutes: number) {
  const safeMinutes = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

function clockLabel(value: string) {
  return new Date(value).toLocaleTimeString('en-KE', {
    timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hour12: false
  });
}

export function StaffClockControls({
  openShiftId,
  clockInAt,
  breakStartedAt,
  breakMinutes,
  branchId,
  branchLabel = null,
  enableOvertime = true,
  canClockIn = true,
  enableEarlyStart = true,
  overtimeReviewerLabel = 'reception',
  latestShiftId = null,
  latestShiftClockOutAt = null,
  scheduledEndAt = null,
  overtimeRequest = null,
  scheduledStartAt = null,
  earlyStartRequest = null
}: {
  openShiftId: string | null;
  clockInAt: string | null;
  breakStartedAt: string | null;
  breakMinutes: number;
  branchId: string;
  branchLabel?: string | null;
  enableOvertime?: boolean;
  canClockIn?: boolean;
  enableEarlyStart?: boolean;
  overtimeReviewerLabel?: string;
  latestShiftId?: string | null;
  latestShiftClockOutAt?: string | null;
  scheduledEndAt?: string | null;
  overtimeRequest?: OvertimeRequest | null;
  scheduledStartAt?: string | null;
  earlyStartRequest?: { id: string; status: string; requested_at: string; early_started_at: string | null; scheduled_start_at: string; reason: string } | null;
}) {
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState('60');
  const [reason, setReason] = useState('');
  const [breakDuration, setBreakDuration] = useState<'20' | '40'>('20');
  const [earlyReason, setEarlyReason] = useState('');
  const [earlyDialogOpen, setEarlyDialogOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [promptOpen, setPromptOpen] = useState(false);
  const [dismissedPromptForShift, setDismissedPromptForShift] = useState<string | null>(null);
  const [localRequest, setLocalRequest] = useState<OvertimeRequest | null>(null);
  const router = useRouter();
  const { toast } = useToast();
  const titleId = useId();

  const open = !!openShiftId;
  const breakOpen = !!breakStartedAt;
  const shiftIdForOvertime = openShiftId ?? latestShiftId;
  const activeRequest = overtimeRequest ?? localRequest;
  const scheduledEndMs = scheduledEndAt ? new Date(scheduledEndAt).getTime() : null;
  const scheduledStartMs = scheduledStartAt ? new Date(scheduledStartAt).getTime() : null;
  const beforeScheduledStart = scheduledStartMs !== null && now < scheduledStartMs;
  const earlyRequestActive = !!earlyStartRequest && (
    earlyStartRequest.status === 'pending' || earlyStartRequest.status === 'needs_review'
    || (earlyStartRequest.status === 'approved' && beforeScheduledStart)
  );
  const scheduledEndReached = scheduledEndMs !== null && now >= scheduledEndMs;
  const latestShiftEndedAtSchedule = !!latestShiftClockOutAt && scheduledEndMs !== null
    && Math.abs(new Date(latestShiftClockOutAt).getTime() - scheduledEndMs) <= 120_000;
  const requestActive = !!activeRequest && ['pending', 'approved', 'needs_admin_approval'].includes(activeRequest.status)
    && !activeRequest.overtime_ended_at;
  const needsOvertimePrompt = enableOvertime && !!shiftIdForOvertime && !activeRequest
    && dismissedPromptForShift !== shiftIdForOvertime
    && (open ? scheduledEndReached : latestShiftEndedAtSchedule);

  useEffect(() => {
    if (open || requestActive || needsOvertimePrompt || beforeScheduledStart || earlyRequestActive) {
      const interval = window.setInterval(() => {
        setNow(Date.now());
        if ((activeRequest && ['pending', 'needs_admin_approval'].includes(activeRequest.status)) || (open && scheduledEndReached) || (beforeScheduledStart && earlyRequestActive)) router.refresh();
      }, 15_000);
      return () => window.clearInterval(interval);
    }
  }, [open, requestActive, needsOvertimePrompt, scheduledEndReached, beforeScheduledStart, earlyRequestActive, activeRequest?.status, router]);

  useEffect(() => {
    if (needsOvertimePrompt) setPromptOpen(true);
  }, [needsOvertimePrompt]);

  const elapsedMinutes = clockInAt && open
    ? Math.max(0, Math.floor((now - new Date(clockInAt).getTime()) / 60_000) - breakMinutes
      - (breakStartedAt ? Math.max(0, Math.floor((now - new Date(breakStartedAt).getTime()) / 60_000)) : 0))
    : 0;
  const earlyElapsedMinutes = earlyStartRequest?.status === 'approved' && earlyStartRequest.early_started_at
    ? Math.max(0, Math.floor((now - new Date(earlyStartRequest.early_started_at).getTime()) / 60_000)) : 0;
  const overtimeStart = activeRequest?.overtime_started_at ?? activeRequest?.created_at;
  const overtimeStop = activeRequest?.overtime_ended_at;
  const overtimeElapsed = overtimeStart
    ? Math.max(0, Math.floor(((overtimeStop ? new Date(overtimeStop).getTime() : now) - new Date(overtimeStart).getTime()) / 60_000))
    : 0;

  async function send(action: 'clock_in' | 'clock_out' | 'break_start' | 'break_end') {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, branchId, ...(action === 'break_start' ? { breakMinutes: Number(breakDuration) } : {}) })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not record your time.', 'error');
        return;
      }
      toast(action === 'clock_in' ? 'Shift started.' : action === 'clock_out' ? 'Shift clock-out recorded.'
        : action === 'break_start' ? `${breakDuration}-minute break started.` : 'Break ended and recorded. Any overrun has been flagged for review.');
      router.refresh();
    } catch {
      toast('Network error. Your time record was not confirmed; refresh before retrying.', 'error');
    } finally {
      setBusy(false);
    }
  }


  async function requestEarlyStart() {
    if (busy || earlyReason.trim().length < 8) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'early_start_request', branchId, reason: earlyReason.trim() })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not submit early-start request.', 'error');
        return;
      }
      setEarlyDialogOpen(false);
      setEarlyReason('');
      toast('Early-start request sent to your branch manager. Wait for approval before beginning work.');
      router.refresh();
    } catch {
      toast('Network error. Check Workforce before retrying.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function requestOvertime() {
    if (busy || !shiftIdForOvertime) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'overtime_request', minutes: Number(minutes), reason, branchId,
          timeEntryId: shiftIdForOvertime
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not submit overtime request.', 'error');
        return;
      }
      const submittedAt = new Date().toISOString();
      setLocalRequest({
        id: result.data?.id, status: 'pending', created_at: submittedAt,
        overtime_started_at: submittedAt, overtime_ended_at: null,
        actual_minutes: null, requested_minutes: Number(minutes)
      });
      setReason('');
      setPromptOpen(false);
      toast(`Overtime request sent to ${overtimeReviewerLabel}. The overtime counter has started.`);
      router.refresh();
    } catch {
      toast('Network error. Check Workforce before submitting again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function endOvertime() {
    if (busy || !activeRequest) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'overtime_end', requestId: activeRequest.id })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not end overtime.', 'error');
        return;
      }
      toast(result.data?.status === 'needs_admin_approval'
        ? 'Overtime ended. The additional time has been sent for admin review.'
        : 'Overtime ended and recorded.');
      router.refresh();
    } catch {
      toast('Network error. Refresh Workforce to confirm the overtime record.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">Shift time recording</p>
          <p className="text-xs text-muted">Attendance is recorded once in Workforce. Your branch schedule controls the automatic shift finish.{branchLabel ? ` Assigned branch: ${branchLabel}.` : ''}</p>
        </div>
        <span className={open ? 'text-ok' : 'text-muted'}>{open ? 'Shift in progress' : 'No open shift'}</span>
      </div>

      {open && <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-panel p-3 sm:grid-cols-3">
        <div><p className="text-xs text-muted">Clocked in</p><p className="font-semibold tabular-nums">{clockLabel(clockInAt!)}</p></div>
        <div><p className="text-xs text-muted">Net time on shift</p><p className="font-semibold tabular-nums">{durationLabel(elapsedMinutes)}</p></div>
        <div><p className="text-xs text-muted">Break</p><p className="font-semibold">{breakOpen ? 'In progress' : `${breakMinutes} min taken`}</p></div>
      </div>}

      {scheduledStartAt && !open && <p className="text-xs text-muted">Scheduled start: {clockLabel(scheduledStartAt)} · Africa/Nairobi</p>}
      {!open && !canClockIn && <p role="status" className="text-sm text-warning">Clock-in is available only during your assigned shift window. Contact the admin if your schedule is missing or incorrect.</p>}
      {beforeScheduledStart && !open && <p role="status" className="text-sm text-muted">Your scheduled shift has not started. {enableEarlyStart ? 'Your branch manager must authorise any early working time.' : 'Wait until your scheduled start time before clocking in.'}</p>}
      {earlyRequestActive && <div className="rounded-xl border border-line bg-panel p-3"><p className="font-semibold">Early-start request · {earlyStartRequest!.status.replaceAll('_',' ')}</p><p className="mt-1 text-xs text-muted">Requested {clockLabel(earlyStartRequest!.requested_at)} · Scheduled start {clockLabel(earlyStartRequest!.scheduled_start_at)}</p>{earlyStartRequest!.status === 'pending' && <p className="mt-1 text-sm text-muted">Waiting for branch manager approval. Do not begin work yet.</p>}{earlyStartRequest!.status === 'approved' && <p className="mt-1 text-sm text-muted">Approved. Early overtime began at {earlyStartRequest!.early_started_at ? clockLabel(earlyStartRequest!.early_started_at) : 'approval'}; {durationLabel(earlyElapsedMinutes)} elapsed. Your attendance clock-in is already active.</p>}{earlyStartRequest!.status === 'needs_review' && <p className="mt-1 text-sm text-warning">The attendance transition needs manager review.</p>}</div>}
      {scheduledEndAt && <p className="text-xs text-muted">
        Scheduled finish: {clockLabel(scheduledEndAt)} · Africa/Nairobi
      </p>}

      <div className="flex flex-wrap gap-2">
        {!open && !requestActive && !beforeScheduledStart && canClockIn && <button type="button" className="btn" disabled={busy} onClick={() => send('clock_in')}>{busy ? 'Saving…' : 'Clock in'}</button>}
        {!open && beforeScheduledStart && !earlyRequestActive && <button type="button" className="btn" disabled={busy} onClick={() => setEarlyDialogOpen(true)}>Request early start</button>}
        {open && !scheduledEndReached && <button type="button" className="btn" disabled={busy || breakOpen} onClick={() => send('clock_out')}>{busy ? 'Saving…' : 'Clock out'}</button>}
        {open && breakOpen && <button type="button" className="btn-ghost" disabled={busy} onClick={() => send('break_end')}>End break</button>}
        {open && !breakOpen && !scheduledEndReached && <div className="flex flex-wrap items-end gap-2"><label className="text-xs text-muted">Break duration<select className="field mt-1" value={breakDuration} onChange={event => setBreakDuration(event.target.value as '20' | '40')}><option value="20">20 minutes</option><option value="40">40 minutes</option></select></label><button type="button" className="btn-ghost" disabled={busy} onClick={() => send('break_start')}>Start break</button></div>}
        {enableOvertime && needsOvertimePrompt && <button type="button" className="btn" onClick={() => setPromptOpen(true)}>Request overtime</button>}
      </div>

      {scheduledEndReached && open && <p role="status" className="text-sm text-muted">
        {breakOpen ? 'Your scheduled shift has ended. End your active break so the system can close the regular shift.' : 'Your scheduled shift has reached its end. The system is closing the regular shift automatically.'}
      </p>}
      {breakOpen && !scheduledEndReached && <p className="text-xs text-muted">Your break is currently running. End it before an early clock-out.</p>}

      {activeRequest && <div className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">Overtime · {durationLabel(overtimeElapsed)}</p>
            <p className="text-xs text-muted">
              {activeRequest.status === 'pending' ? `Waiting for ${overtimeReviewerLabel} approval`
                : activeRequest.status === 'needs_admin_approval' ? 'Waiting for admin approval'
                : activeRequest.status === 'rejected' ? 'Request rejected'
                : activeRequest.overtime_ended_at ? 'Overtime session ended'
                : 'Approved · you may continue working'}
            </p>
          </div>
          {activeRequest.status === 'approved' && !activeRequest.overtime_ended_at && (
            <button type="button" className="btn" disabled={busy} onClick={endOvertime}>{busy ? 'Saving…' : 'End OVT'}</button>
          )}
        </div>
        {activeRequest.overtime_ended_at && <p className="mt-2 text-xs text-muted">Actual overtime: {activeRequest.actual_minutes ?? overtimeElapsed} min</p>}
      </div>}

      {beforeScheduledStart && <Dialog open={earlyDialogOpen} onClose={() => setEarlyDialogOpen(false)} labelledBy={titleId}><div className="p-6"><p className="text-xs font-semibold uppercase tracking-wide text-brand">Early attendance</p><h2 id={titleId} className="mt-1 font-display text-2xl font-semibold">Request an early start</h2><p className="mt-2 text-sm text-muted">Your branch manager must approve before the early attendance clock-in is recorded. Approval starts your attendance clock immediately.</p><label className="mt-4 block text-sm">Reason<textarea className="field mt-1 !min-h-20" maxLength={500} value={earlyReason} onChange={event => setEarlyReason(event.target.value)} placeholder="Explain why you need to begin early" /></label><div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEarlyDialogOpen(false)}>Cancel</button><button type="button" className="btn" disabled={busy || earlyReason.trim().length < 8} onClick={requestEarlyStart}>{busy ? 'Sending…' : 'Send request'}</button></div></div></Dialog>}
      {enableOvertime && <Dialog open={promptOpen && needsOvertimePrompt} onClose={() => setPromptOpen(false)} labelledBy={titleId}>
        <div className="p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Scheduled shift complete</p>
          <h2 id={titleId} className="mt-1 font-display text-2xl font-semibold">Do you need overtime?</h2>
          <p className="mt-2 text-sm text-muted">Your regular shift is being closed at the branch manager’s scheduled finish. Submit a request if you need to continue working. The overtime timer starts when you send the request.</p>
          <div className="mt-4 grid gap-3">
            <label className="text-sm">Requested overtime
              <select className="field mt-1" value={minutes} onChange={event => setMinutes(event.target.value)}>
                <option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">1.5 hours</option>
                <option value="120">2 hours</option><option value="180">3 hours</option><option value="240">4 hours</option>
              </select>
            </label>
            <label className="text-sm">Reason
              <textarea className="field mt-1 !min-h-20" maxLength={500} value={reason} onChange={event => setReason(event.target.value)}
                placeholder="Explain why additional time is needed" />
            </label>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setDismissedPromptForShift(shiftIdForOvertime); setPromptOpen(false); }}>Not required</button>
            <button type="button" className="btn" disabled={busy || reason.trim().length < 8} onClick={requestOvertime}>{busy ? 'Sending…' : 'Send overtime request'}</button>
          </div>
        </div>
      </Dialog>}
    </section>
  );
}
