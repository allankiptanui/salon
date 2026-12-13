import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site-url';

export default function sitemap(): MetadataRoute.Sitemap {
  const u = siteUrl();
  const pages = [
    { path: '', priority: 1 },
    { path: '/services', priority: 0.9 },
    { path: '/about', priority: 0.8 },
    { path: '/contact', priority: 0.8 },
    { path: '/gallery', priority: 0.6 },
    { path: '/privacy', priority: 0.3 },
    { path: '/terms', priority: 0.3 }
  ];
  return pages.map(({ path, priority }) => ({
    url: \`\${u}\${path}\`,
    changeFrequency: 'weekly',
    priority
  }));
}
