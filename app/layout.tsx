import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Lilland Salon — book your appointment',
  description: 'Online booking, staff schedules and salon management.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
