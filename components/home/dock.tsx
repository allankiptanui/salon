import Link from 'next/link';
import { Phone } from 'lucide-react';
import { BOOK_HREF } from '@/lib/site-const';

// Phone-only actions kept within thumb reach.
export function MobileDock({ tel }: { tel: string | null }) {
  return (
    <>
      <div aria-hidden className="h-20 md:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-line bg-bg/90 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {tel && <a href={tel} className="btn-ghost min-h-12"><Phone size={16} aria-hidden /> Call</a>}
        <Link href={BOOK_HREF} className="btn min-h-12 flex-1">Book an appointment</Link>
      </div>
    </>
  );
}
