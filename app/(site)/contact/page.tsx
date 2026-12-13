import Link from 'next/link';
import type { Metadata } from 'next';
import { Clock3, MapPin, Phone, ArrowRight, CalendarDays } from 'lucide-react';
import { getPublicSite, mapsLink, telLink } from '@/lib/site';
import { BOOK_HREF } from '@/lib/site-const';

export const metadata: Metadata = {
  title: 'Contact and branches',
  description: 'Find Lilland Salon branch information and appointment details.',
  alternates: { canonical: '/contact' }
};

export default async function ContactPage() {
  const { settings, branches } = await getPublicSite(1);
  const hasDirectContact = Boolean(settings.phone || settings.address || settings.openingHours);
  return (
    <div className="min-h-[65vh] bg-[#fbf7ee]">
      <section className="border-b border-[#e9dfcd] bg-[#fffdf8]">
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
          <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#ad791b]">We are here to help</p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-[#123b26] sm:text-5xl">Contact Lilland Salon</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#656457]">Find the salon branch information currently on file, or use the online booking journey to review services and appointment availability.</p>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-9 sm:px-8 lg:grid-cols-[1.05fr_.95fr]">
        <section className="rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-5 shadow-sm sm:p-7">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#ad791b]">Branch information</p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#123b26]">Visit a Lilland branch</h2>
          {branches.length ? <ul className="mt-5 space-y-3">{branches.map((branch)=><li key={branch.id} className="rounded-xl border border-[#eee5d7] bg-[#fbf7ee] p-4"><div className="flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2e3c3] text-[#a87519]"><MapPin size={17}/></span><div><p className="font-semibold text-[#203a28]">{branch.name}{branch.isPrimary?' · Main branch':''}</p>{branch.address&&<p className="mt-1 text-sm text-[#656457]">{branch.address}</p>}<p className="mt-1 text-[10px] leading-4 text-[#878273]">Area label currently saved in the booking system; confirm exact directions before travelling.</p></div></div></li>)}</ul> : <p className="mt-4 text-sm text-[#777568]">Branch information is being updated.</p>}
          {hasDirectContact ? <div className="mt-5 border-t border-[#eee5d7] pt-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-[#777568]">Salon contact details</h3><ul className="mt-3 space-y-3 text-sm text-[#55594f]">{settings.phone&&<li className="flex items-center gap-2"><Phone size={15} className="text-[#b88724]"/><a href={telLink(settings.phone)}>{settings.phone}</a></li>}{settings.address&&<li className="flex items-center gap-2"><MapPin size={15} className="text-[#b88724]"/><a href={mapsLink(settings.address)} target="_blank" rel="noopener noreferrer">{settings.address}</a></li>}{settings.openingHours&&<li className="flex items-center gap-2"><Clock3 size={15} className="text-[#b88724]"/>{settings.openingHours}</li>}</ul></div> : <p className="mt-5 rounded-xl border border-[#e8dfce] bg-[#fbf7ee] p-4 text-xs leading-5 text-[#716d61]">A public phone number, email address, full street directions and opening hours have not yet been added to the salon's public settings. We have not displayed unverified contact details.</p>}
        </section>

        <section className="flex flex-col justify-between rounded-2xl bg-[#064522] p-6 text-white shadow-sm sm:p-8">
          <div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#e3bd69]">Appointments</p><h2 className="mt-2 font-display text-3xl font-semibold">Plan your next visit.</h2><p className="mt-3 text-sm leading-6 text-white/80">The booking page lets you select a branch, service, stylist and an available time. Review the details shown before you submit an appointment request.</p></div>
          <div className="mt-8"><Link href={BOOK_HREF} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#d9aa43] px-5 text-sm font-bold text-[#173722]">Open online booking <CalendarDays size={16}/></Link><p className="mt-3 text-[10px] leading-5 text-white/65">Online booking availability depends on current service availability and published booking terms.</p></div>
        </section>
      </div>
      <div className="mx-auto max-w-7xl px-5 pb-10 sm:px-8"><Link href="/about" className="text-xs font-semibold text-[#07502a] underline decoration-[#c99b34] underline-offset-4">Learn more about Lilland Salon <ArrowRight size={13} className="inline"/></Link></div>
    </div>
  );
}
