import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PublicPhoto } from '@/lib/site';
import type { Pair } from '@/components/home/before-after';

// Sample pictures for the public /salon page, used only until the salon uploads its own gallery.
// Drop files into public/photos/ with these names (webp, jpg, jpeg or png):
//   hero, before, after, gallery-1 ... gallery-4
// A slot with no file is simply left out, so the page never shows a broken image or a drawing.
const EXTS = ['webp', 'jpg', 'jpeg', 'png'];

function find(name: string): string | null {
  for (const ext of EXTS) {
    if (existsSync(join(process.cwd(), 'public', 'photos', `${name}.${ext}`))) return `/photos/${name}.${ext}`;
  }
  return null;
}

export function samplePhotos() {
  const before = find('before');
  const after = find('after');
  const pair: Pair | null = before && after ? { name: 'Sample transformation', before, after, sample: true } : null;
  const gallery: PublicPhoto[] = [1, 2, 3, 4].flatMap((n) => {
    const url = find(`gallery-${n}`);
    return url ? [{ id: `sample-${n}`, url, alt: `Salon sample photo ${n}`, caption: 'Sample photo' }] : [];
  });
  return { hero: find('hero'), pair, gallery };
}
