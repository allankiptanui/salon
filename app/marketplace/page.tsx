import type { Metadata } from 'next';
import { IndependentMarketplace } from '@/components/independent-marketplace';

export const metadata: Metadata = {
  title: 'Find an independent stylist',
  description: 'Discover independent hair, beauty and wellness professionals on Lilland.'
};

export default function MarketplacePage() {
  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><IndependentMarketplace /></main>;
}
