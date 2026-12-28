import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Inter } from 'next/font/google';
import { ToastProvider } from '@/components/ui/toast';
import { Analytics } from '@vercel/analytics/next';

// Fonts are self-hosted by Next at build time (no runtime request to Google, no layout shift).
const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600', '700'], style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

import { siteUrl } from '@/lib/site-url';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'Lilland Salon — hair, beauty and wellness in Nairobi', template: '%s · Lilland Salon' },
  description: 'Book your appointment online with Lilland Salon. Choose your service, your stylist and a time that suits you.',
  openGraph: { type: 'website', siteName: 'Lilland Salon', title: 'Lilland Salon', description: 'Book your appointment online in under a minute.' }
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#FAF7F2' }, { media: '(prefers-color-scheme: dark)', color: '#14110F' }]
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable}`}>
      <body suppressHydrationWarning>
        <ToastProvider>{children}</ToastProvider>
        <Analytics />
      </body>
    </html>
  );
}
