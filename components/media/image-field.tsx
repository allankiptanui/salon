'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/ui/dialog';
import { uploadImage } from './upload';

// One photo for a service or a stylist: shows the current one, lets a manager replace or remove it.
export function ImageField({ target, id, url, label, round = false }: { target: 'service' | 'staff'; id: string; url: string | null; label: string; round?: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const shape = round ? 'rounded-full' : 'rounded-2xl';

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true);
    const r = await uploadImage(f, target, id);
    setBusy(false);
    if (r.ok) { toast('Photo saved.'); router.refresh(); } else toast(r.message, 'error');
  }
  async function remove() {
    setBusy(true);
    const r = await fetch(`/api/v1/salon/manage/media/${id}?target=${target}`, { method: 'DELETE' });
    setBusy(false); setConfirm(false);
    if (r.ok) { toast('Photo removed.'); router.refresh(); } else toast('Could not remove the photo.', 'error');
  }

  return (
    <div className="flex items-center gap-3">
      <div className={`relative h-20 w-20 shrink-0 overflow-hidden border border-line bg-champagne ${shape}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-brand"><ImagePlus size={22} aria-hidden /></span>}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={pick} aria-label={`${url ? 'Replace' : 'Add'} photo for ${label}`} />
        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Working…' : url ? 'Replace photo' : 'Add photo'}</button>
        {url && <button type="button" className="inline-flex items-center gap-1 text-xs text-danger hover:underline" disabled={busy} onClick={() => setConfirm(true)}><Trash2 size={13} aria-hidden /> Remove</button>}
        <p className="text-[11px] text-muted">JPG, PNG or WebP, up to 5 MB</p>
      </div>
      <ConfirmDialog open={confirm} title="Remove this photo?" description="It disappears from the website straight away." confirmLabel="Remove" cancelLabel="Keep it" danger busy={busy} onConfirm={remove} onCancel={() => setConfirm(false)} />
    </div>
  );
}
