import Link from 'next/link';
import { Logo } from '@/components/ui/logo';
import { mapsLink, telLink } from '@/lib/site';
import type { SalonSettings } from '@/lib/settings';

export function SiteFooter({ s }: { s: SalonSettings }) {
  return (
    <footer className="mt-24 border-t border-line bg-card/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3">
        <div><Logo name={s.salonName} /><p className="mt-4 max-w-xs text-sm text-muted">Book online, choose your stylist and pick a time that suits you.</p></div>
        <nav aria-label="Footer" className="text-sm">
          <p className="label">Explore</p>
          <ul className="space-y-2"><li><Link className="hover:text-brand" href="/salon">The salon</Link></li><li><Link className="hover:text-brand" href="/marketplace">Marketplace</Link></li><li><Link className="hover:text-brand" href="/professionals">For professionals</Link></li><li><Link className="hover:text-brand" href="/services">Services and prices</Link></li><li><Link className="hover:text-brand" href="/gallery">Gallery</Link></li><li><Link className="hover:text-brand" href="/login">Sign in</Link></li><li><Link className="hover:text-brand" href="/signup">Create account</Link></li></ul>
        </nav>
        <div className="text-sm">
          <p className="label">Contact</p>
          <ul className="space-y-2 text-muted">
            {s.phone && <li><a className="hover:text-brand" href={telLink(s.phone)}>{s.phone}</a></li>}
            {s.address && <li><a className="hover:text-brand" href={mapsLink(s.address)} target="_blank" rel="noopener noreferrer">{s.address}</a></li>}
            {s.openingHours && <li>{s.openingHours}</li>}
            {!s.phone && !s.address && !s.openingHours && <li>Contact details are coming soon.</li>}
          </ul>
        </div>
      </div>
      <p className="border-t border-line py-5 text-center text-xs text-muted">© {new Date().getFullYear()} {s.salonName}. All rights reserved.</p>
    </footer>
  );
}
