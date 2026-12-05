// Public address of the website (used for canonical links, sitemap and social previews).
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
