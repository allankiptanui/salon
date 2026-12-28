import './globals.css';
import type { Metadata, Viewport } from 'next';
import { ToastProvider } from '@/components/ui/toast';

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
    <html lang="en" suppressHydrationWarning >
      <body suppressHydrationWarning>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
