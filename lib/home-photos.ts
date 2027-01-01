import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PublicPhoto } from '@/lib/site';

// Locally uploaded salon assets take priority. Stock images are used only for
// the hero and editorial gallery; they are never presented as client results.
const EXTS = ['webp', 'jpg', 'jpeg', 'png'];
const STOCK = {
  hero: 'https://images.unsplash.com/photo-1675034743339-0b0747047727?auto=format&fit=crop&w=1600&q=85',
  gallery: [
    'https://images.unsplash.com/photo-1675034743339-0b0747047727?auto=format&fit=crop&w=1000&q=85',
    'https://images.unsplash.com/photo-1677738812114-2aba99f22b98?auto=format&fit=crop&w=1000&q=85',
    'https://images.unsplash.com/photo-1791714888598-a38edf211343?auto=format&fit=crop&w=1000&q=85'
  ]
};

function find(name: string): string | null {
  for (const ext of EXTS) {
    if (existsSync(join(process.cwd(), 'public', 'photos', `${name}.${ext}`))) return `/photos/${name}.${ext}`;
  }
  return null;
}

export function samplePhotos() {
  const gallery: PublicPhoto[] = [1, 2, 3, 4].map((n) => ({
    id: `stock-${n}`,
    url: find(`gallery-${n}`) ?? STOCK.gallery[(n - 1) % STOCK.gallery.length],
    alt: `Editorial salon photography ${n}`,
    caption: 'Editorial salon inspiration'
  }));
  return { hero: find('hero') ?? STOCK.hero, gallery };
}
