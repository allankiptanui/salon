import { MAX_IMAGE_BYTES } from '@/lib/media';

// Browser-side helper: quick friendly checks first (the server re-checks everything), then upload.
export async function uploadImage(file: File, target: 'gallery' | 'service' | 'staff', id?: string, alt?: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { ok: false, message: 'Please choose a JPG, PNG or WebP image.' };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, message: 'That image is over 5 MB. Please choose a smaller one.' };
  const fd = new FormData();
  fd.set('file', file); fd.set('target', target);
  if (id) fd.set('id', id);
  if (alt) fd.set('alt', alt);
  try {
    const r = await fetch('/api/v1/salon/manage/media', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true } : { ok: false, message: j.error?.message ?? 'Upload failed.' };
  } catch { return { ok: false, message: 'Network problem. Please try again.' }; }
}
