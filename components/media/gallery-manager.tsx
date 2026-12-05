'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2, Upload } from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/ui/dialog';
import { uploadImage } from './upload';

export type GalleryItem = { id: string; url: string; alt: string; caption: string | null };

function Tile({ item, onDelete }: { item: GalleryItem; onDelete: (i: GalleryItem) => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [alt, setAlt] = useState(item.alt);
  const [saving, setSaving] = useState(false);
  async function save() {
    if (alt === item.alt) return;
    setSaving(true);
    const r = await fetch(`/api/v1/salon/manage/media/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ alt, caption: item.caption ?? '' }) });
    setSaving(false);
    if (r.ok) { toast('Description saved.'); router.refresh(); } else toast('Could not save the description.', 'error');
  }
  return (
    <li className="card overflow-hidden !p-0">
      <div className="aspect-[4/3] bg-champagne">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.url} alt={item.alt} loading="lazy" className="h-full w-full object-cover" />
      </div>
      <div className="space-y-2 p-3">
        <label className="label !mb-0" htmlFor={`alt-${item.id}`}>Description (for screen readers)</label>
        <input id={`alt-${item.id}`} className="field !min-h-9 text-xs" value={alt} maxLength={160} onChange={(e) => setAlt(e.target.value)} onBlur={save} placeholder="e.g. Silk press finished with soft curls" disabled={saving} />
        <button type="button" className="inline-flex items-center gap-1 text-xs text-danger hover:underline" onClick={() => onDelete(item)}><Trash2 size={13} aria-hidden /> Delete</button>
      </div>
    </li>
  );
}

export function GalleryManager({ items }: { items: GalleryItem[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [alt, setAlt] = useState('');
  const [del, setDel] = useState<GalleryItem | null>(null);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []); e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    let done = 0;
    for (const f of files.slice(0, 10)) {
      const r = await uploadImage(f, 'gallery', undefined, files.length === 1 ? alt : '');
      if (r.ok) done++; else toast(`${f.name}: ${r.message}`, 'error');
    }
    setBusy(false); setAlt('');
    if (done) { toast(done === 1 ? 'Photo added.' : `${done} photos added.`); router.refresh(); }
  }
  async function remove() {
    if (!del) return;
    setBusy(true);
    const r = await fetch(`/api/v1/salon/manage/media/${del.id}?target=gallery`, { method: 'DELETE' });
    setBusy(false); setDel(null);
    if (r.ok) { toast('Photo deleted.'); router.refresh(); } else toast('Could not delete the photo.', 'error');
  }

  return (
    <div>
      <div className="card mb-6 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="new-alt">Description of the photo (optional, helps accessibility)</label>
          <input id="new-alt" className="field" value={alt} maxLength={160} onChange={(e) => setAlt(e.target.value)} placeholder="Used when you add a single photo" />
          <p className="help">Up to 10 photos at a time. JPG, PNG or WebP, 5 MB each. Only upload photos you own or have permission to show.</p>
        </div>
        <div>
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={pick} aria-label="Choose photos to upload" />
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}><Upload size={16} aria-hidden /> {busy ? 'Uploading…' : 'Upload photos'}</button>
        </div>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((i) => <Tile key={i.id} item={i} onDelete={setDel} />)}</ul>
      <ConfirmDialog open={!!del} title="Delete this photo?" description="It is removed from the website gallery and cannot be restored." confirmLabel="Delete" cancelLabel="Keep it" danger busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />
    </div>
  );
}
