'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function ReviewForm({ appointmentId }: { appointmentId: string }) {
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  async function submit() {
    if (busy || sent) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId, rating, comment: comment.trim() || undefined })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not submit review. Please try again.', 'error');
        return;
      }
      setSent(true);
      toast('Review submitted for moderation.');
      router.refresh();
    } catch {
      toast('Network error. Your review was not submitted; please try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (sent) return <p role="status" className="mt-3 text-xs text-muted">Review submitted · awaiting moderation</p>;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-sm font-medium">How was your service?</p>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <fieldset>
          <legend className="text-xs text-muted">Your rating</legend>
          <div className="mt-1 flex items-center gap-1" role="group" aria-label="Choose a rating from 1 to 5 stars" onMouseLeave={() => setHoverRating(0)}>
            {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" disabled={busy}
              className="min-h-11 min-w-9 rounded text-2xl leading-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:opacity-60"
              style={{ color: n <= (hoverRating || rating) ? '#eab308' : '#9ca3af' }}
              aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} aria-pressed={rating === n}
              onMouseEnter={() => setHoverRating(n)} onFocus={() => setHoverRating(n)}
              onBlur={() => setHoverRating(0)} onClick={() => setRating(n)}>★</button>)}
          </div>
          <p className="mt-1 text-xs text-muted" aria-live="polite">{rating} out of 5 stars</p>
        </fieldset>
        <label className="min-w-48 flex-1 text-xs text-muted">Comment (optional)
          <input className="field mt-1" value={comment} onChange={e => setComment(e.target.value)} maxLength={1200}
            placeholder="Share what went well or what could improve" disabled={busy} />
        </label>
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={submit}>{busy ? 'Submitting…' : 'Submit review'}</button>
      </div>
      <p className="mt-1 text-xs text-muted">Only verified completed appointments can be reviewed. Reviews are moderated before appearing in public quality metrics.</p>
    </div>
  );
}
