// Image upload rules + URL helpers. Pure functions (no I/O) so they are unit-tested.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const BUCKET = 'salon-media';
export type ImageKind = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' };

/** Identify the file from its first bytes (the browser-supplied type and file name are not trusted). */
export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return { mime: 'image/png', ext: 'png' };
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

export type Target = 'gallery' | 'service' | 'staff';
export const isTarget = (v: unknown): v is Target => v === 'gallery' || v === 'service' || v === 'staff';

/** Storage path for a new upload. Random name, so replacing a photo never serves a stale cached copy. */
export function newPath(target: Target, id: string | null, ext: string, uuid: string): string {
  return target === 'gallery' ? `gallery/${uuid}.${ext}` : `${target === 'service' ? 'services' : 'staff'}/${id}/${uuid}.${ext}`;
}

/** Only paths we created are ever deleted/served: no "..", no absolute paths, known prefixes. */
export function isSafePath(p: unknown): p is string {
  return typeof p === 'string' && p.length < 200 && !p.includes('..') && /^(gallery|services|staff)\/[A-Za-z0-9/_-]+\.(jpg|png|webp)$/.test(p);
}

/** Public URL of a stored image (the project URL is public by design; the bucket is read-only to visitors). */
export function mediaUrl(path: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!path || !base || !isSafePath(path)) return null;
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/${BUCKET}/${path}`;
}
