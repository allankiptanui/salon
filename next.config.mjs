const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }
];

// Allow optimised images from this project's Supabase Storage only.
let host;
try { host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').hostname; } catch { host = undefined; }

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      ...(host ? [{ protocol: 'https', hostname: host, pathname: '/storage/v1/object/public/salon-media/**' }] : []),
      { protocol: 'https', hostname: 'images.unsplash.com' }
    ]
  },
  async headers() { return [{ source: '/:path*', headers }]; }
};
export default nextConfig;
