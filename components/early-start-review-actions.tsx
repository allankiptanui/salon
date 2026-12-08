'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function EarlyStartReviewActions({ requestId }: { requestId: string }) {
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  async function submit() {
    if (busy || (decision === 'rejected' && note.trim().length < 8)) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'early_start_review', requestId, decision, note: note.trim() })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not review early-start request.', 'error');
        return;
      }
      toast(decision === 'approved' ? 'Early start authorised. The timer starts now.' : 'Early-start request rejected.');
      router.refresh();
    } catch {
      toast('Network error. Refresh Workforce before retrying.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <label className="text-xs text-muted">Decision
        <select className="field mt-1" value={decision} onChange={event => setDecision(event.target.value as 'approved' | 'rejected')}>
          <option value="approved">Approve</option>
          <option value="rejected">Reject</option>
        </select>
      </label>
      <label className="min-w-48 flex-1 text-xs text-muted">Review note {decision === 'rejected' ? '(required)' : '(optional)'}
        <input className="field mt-1" maxLength={500} value={note} onChange={event => setNote(event.target.value)} />
      </label>
      <button type="button" className="btn btn-sm" disabled={busy || (decision === 'rejected' && note.trim().length < 8)} onClick={submit}>
        {busy ? 'Saving…' : 'Submit decision'}
      </button>
    </div>
  );
}
