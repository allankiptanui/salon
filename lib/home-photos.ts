import type { PublicPhoto } from '@/lib/site';
import type { Pair } from '@/components/home/before-after';

// Free-to-use Unsplash stock photography. These are illustrative samples, not Lilland client work.
// The salon's own published uploads continue to take precedence on the public page.
const stock = {
  hero: 'https://images.unsplash.com/photo-1677738812114-2aba99f22b98?auto=format&fit=crop&w=1400&q=85',
  styling: 'https://images.unsplash.com/photo-1701976333339-1d41dad8138b?auto=format&fit=crop&w=1400&q=85',
  braiding: 'https://images.unsplash.com/photo-1763048208932-cbe149724374?auto=format&fit=crop&w=1400&q=85',
};

export function samplePhotos() {
  const pair: Pair = {
    name: 'Stock style inspiration',
    before: stock.braiding,
    after: stock.styling,
    sample: true,
  };
  const gallery: PublicPhoto[] = [
    { id: 'stock-1', url: stock.styling, alt: 'Hair stylist curling a client’s hair', caption: 'Styling inspiration' },
    { id: 'stock-2', url: stock.braiding, alt: 'Two women braiding hair in a salon', caption: 'Braiding inspiration' },
    { id: 'stock-3', url: stock.hero, alt: 'Client receiving a professional beauty service', caption: 'Beauty inspiration' },
  ];
  return { hero: stock.hero, pair, gallery };
}
