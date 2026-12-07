'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function FavoriteStylistButton({ staffId, initial }: { staffId: string; initial: boolean }) {
  const [favourite, setFavourite] = useState(initial);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  async function toggle() {
    if (busy) return;
    const next = !favourite;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/customer/favorites', {
        method: favourite ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not update favourite stylist.', 'error');
        return;
      }
      setFavourite(next);
      toast(next ? 'Stylist added to favourites.' : 'Stylist removed from favourites.');
      router.refresh();
    } catch {
      toast('Network error. Your favourites were not changed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return <button type="button" className="btn-ghost btn-sm" disabled={busy} aria-pressed={favourite} onClick={toggle}>
    {busy ? 'Saving…' : favourite ? '★ Favourite' : '☆ Add favourite'}
  </button>;
}
