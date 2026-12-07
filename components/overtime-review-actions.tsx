'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function OvertimeReviewActions({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  function begin(next: 'approved' | 'rejected') {
    setDecision(next);
    setNote('');
    setOpen(true);
  }

  async function submit() {
    if (busy || (decision === 'rejected' && note.trim().length < 8)) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'overtime_review', requestId: id, decision, note: note.trim() })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not update overtime request.', 'error');
        return;
      }
      toast(result.data?.status === 'needs_admin_approval'
        ? 'Escalated for admin approval.'
        : `Overtime request ${decision}.`);
      setOpen(false);
      router.refresh();
    } catch {
      toast('Network error. Refresh the workforce page before retrying.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => begin('approved')}>Approve</button>
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => begin('rejected')}>Reject</button>
      </div>
      {open && (
        <div className="w-full max-w-md rounded-xl border border-line bg-panel p-3" aria-label="Review overtime request">
          <p className="text-sm font-medium">{decision === 'approved' ? 'Approve overtime' : 'Reject overtime'}</p>
          <label className="mt-2 block text-xs text-muted">
            {decision === 'rejected' ? 'Rejection reason (at least 8 characters)' : 'Review note (optional)'}
            <textarea
              className="field mt-1 !min-h-16"
              maxLength={500}
              value={note}
              onChange={event => setNote(event.target.value)}
              placeholder={decision === 'rejected' ? 'Explain why this request is declined' : 'Add context for the staff member'}
            />
          </label>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-sm" disabled={busy || (decision === 'rejected' && note.trim().length < 8)} onClick={submit}>
              {busy ? 'Saving…' : 'Confirm decision'}
            </button>
            <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <p className="mt-2 text-xs text-muted">Requests above the manager approval limit are escalated to an administrator automatically.</p>
        </div>
      )}
    </div>
  );
}
