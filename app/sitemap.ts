import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site-url';

export default function sitemap(): MetadataRoute.Sitemap {
  const u = siteUrl();
  return ['', '/salon', '/marketplace', '/professionals', '/services', '/gallery', '/login', '/signup'].map((p) => ({ url: `${u}${p}`, changeFrequency: 'weekly', priority: p === '' ? 1 : 0.7 }));
}
