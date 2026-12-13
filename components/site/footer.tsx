import Link from 'next/link';
import { Clock3, MapPin, Phone } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { mapsLink, telLink } from '@/lib/site';
import type { SalonSettings } from '@/lib/settings';
export function SiteFooter({ s }: { s: SalonSettings }) {
  return (
    <footer className="mt-3 border-t border-[#e8dfcd] bg-[#fffdf8]">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-8 sm:grid-cols-2 sm:px-7 lg:grid-cols-[1.25fr_.75fr_1fr_1fr] lg:gap-10 lg:px-9">
        <div><Logo name={s.salonName}/><p className="mt-3 max-w-[15rem] text-xs leading-5 text-[#777568]">Look beautiful. Feel confident. Thoughtful beauty and grooming, with care in every detail.</p></div>
        <nav aria-label="Footer links" className="text-xs">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[.17em] text-[#b17a18]">Quick Links</p>
          <ul className="space-y-2 text-[#4e5348]"><li><Link href="/">Home</Link></li><li><Link href="/services">Services</Link></li><li><Link href="/gallery">Gallery</Link></li><li><Link href="/login">Sign in</Link></li></ul>
        </nav>
        <div className="text-xs">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[.17em] text-[#b17a18]">Contact Us</p>
          <ul className="space-y-3 text-[#646458]">
            {s.phone && <li className="flex items-start gap-2"><Phone size={14} className="mt-0.5 shrink-0 text-[#b88724]"/><a href={telLink(s.phone)}>{s.phone}</a></li>}
            {s.address && <li className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 shrink-0 text-[#b88724]"/><a href={mapsLink(s.address)} target="_blank" rel="noopener noreferrer">{s.address}</a></li>}
            {s.openingHours && <li className="flex items-start gap-2"><Clock3 size={14} className="mt-0.5 shrink-0 text-[#b88724]"/><span>{s.openingHours}</span></li>}
            {!s.phone && !s.address && !s.openingHours && <li>Contact details will appear here.</li>}
          </ul>
        </div>
        <div className="text-xs">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[.17em] text-[#b17a18]">Stay Connected</p>
          <p className="max-w-[15rem] leading-5 text-[#777568]">Follow the Lilland experience and discover the latest salon looks.</p>
          <div className="mt-3 flex gap-2 text-[#183e27]"><span className="rounded-full border border-[#e6d9bf] px-3 py-1.5">Beauty</span><span className="rounded-full border border-[#e6d9bf] px-3 py-1.5">Care</span><span className="rounded-full border border-[#e6d9bf] px-3 py-1.5">Confidence</span></div>
        </div>
      </div>
      <div className="border-t border-[#eee5d7] px-4 py-3 text-center text-[10px] text-[#878273]">© {new Date().getFullYear()} {s.salonName}. All rights reserved.</div>
    </footer>
  );
}
