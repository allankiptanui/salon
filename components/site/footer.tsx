import Link from 'next/link';
import { ArrowRight, Clock3, MapPin, Phone } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { mapsLink, telLink } from '@/lib/site';
import type { SalonSettings } from '@/lib/settings';
import { BOOK_HREF } from '@/lib/site-const';

export function SiteFooter({ s }: { s: SalonSettings }) {
  return (
    <footer className="mt-0 border-t border-[#e8dfcd] bg-[#fffdf8]">
      <div className="mx-auto grid max-w-7xl gap-7 px-5 py-7 sm:grid-cols-2 sm:px-7 lg:grid-cols-[1.2fr_.7fr_1fr_1fr] lg:gap-9 lg:px-9">
        <div>
          <Logo name={s.salonName}/>
          <p className="mt-2.5 max-w-[15rem] text-[10px] leading-5 text-[#777568]">Look beautiful. Feel confident. Thoughtful beauty and grooming, with care in every detail.</p>
        </div>
        <nav aria-label="Footer links" className="text-xs">
          <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[.17em] text-[#b17a18]">Quick Links</p>
          <ul className="space-y-1.5 text-[#4e5348]">
            <li><Link href="/">Home</Link></li>
            <li><Link href="/services">Services</Link></li>
            <li><Link href="/gallery">Gallery</Link></li>
            <li><Link href="/login">Sign in</Link></li>
          </ul>
        </nav>
        <div className="text-xs">
          <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[.17em] text-[#b17a18]">Connect With Us</p>
          <ul className="space-y-2.5 text-[#646458]">
            {s.phone && <li className="flex items-start gap-2"><Phone size={13} className="mt-0.5 shrink-0 text-[#b88724]"/><a href={telLink(s.phone)}>{s.phone}</a></li>}
            {s.address && <li className="flex items-start gap-2"><MapPin size={13} className="mt-0.5 shrink-0 text-[#b88724]"/><a href={mapsLink(s.address)} target="_blank" rel="noopener noreferrer">{s.address}</a></li>}
            {s.openingHours && <li className="flex items-start gap-2"><Clock3 size={13} className="mt-0.5 shrink-0 text-[#b88724]"/><span>{s.openingHours}</span></li>}
            {!s.phone && !s.address && !s.openingHours && <li>Contact details will appear here.</li>}
          </ul>
        </div>
        <div className="text-xs">
          <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[.17em] text-[#b17a18]">Your Next Visit</p>
          <p className="max-w-[15rem] leading-5 text-[#777568]">Choose your preferred service, stylist and appointment time at Lilland Salon.</p>
          <Link href={BOOK_HREF} className="mt-3 inline-flex min-h-8 items-center gap-2 rounded-full bg-[#07502a] px-4 text-[10px] font-semibold text-white transition hover:bg-[#0b6336]">Book an Appointment <ArrowRight size={12}/></Link>
        </div>
      </div>
      <div className="border-t border-[#eee5d7] px-4 py-3 text-center text-[10px] text-[#878273]">© {new Date().getFullYear()} {s.salonName}. All rights reserved. <span className="mx-2">·</span><Link href="/privacy">Privacy Policy</Link><span className="mx-2">|</span><Link href="/terms">Terms of Service</Link></div>
    </footer>
  );
}
