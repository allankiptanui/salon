import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/ui/logo';
import { ThemeSwitch } from '@/components/site/theme-switch';
import { IndependentMarketplace } from '@/components/independent-marketplace';

export const metadata: Metadata = {
  title: 'Find an independent stylist',
  description: 'Discover independent hair, beauty and wellness professionals on Lilland.'
};

export default function MarketplacePage() {
  return (
    <>
      <header className="border-b border-line">
        <nav aria-label="Site" className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link href="/" aria-label="Lilland home"><Logo compact /></Link>
          <div className="flex items-center gap-2">
            <Link href="/salon" className="btn-ghost btn-sm">Salon</Link>
            <Link href="/professionals" className="btn-ghost btn-sm">For pros</Link>
            <ThemeSwitch />
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><IndependentMarketplace /></main>
    </>
  );
}
