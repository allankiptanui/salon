'use client';
import Link from 'next/link';
import { useId, useState } from 'react';
import { CalendarDays, Menu, UserRound, X } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { Dialog } from '@/components/ui/dialog';
import { BOOK_HREF } from '@/lib/site-const';
const LINKS = [['/', 'Home'], ['/services', 'Services'], ['/#about', 'About'], ['/gallery', 'Gallery'], ['/#visit', 'Contact']] as const;
export function SiteHeader({ name, hasTeam, hasGallery }: { name: string; hasTeam: boolean; hasGallery: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const links = LINKS.filter(([href]) => href !== '/gallery' || hasGallery);
  return (
    <header className="site-header sticky top-0 z-40 border-b border-[#eadfc9] bg-[#fffdf8]/95 backdrop-blur-xl">
      <div className="mx-auto flex h-[4.1rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-9">
        <Link href="/" aria-label={name + ' home'} className="shrink-0"><Logo name={name}/></Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          {links.map(([href, label]) => <Link key={href} href={href} className="rounded-full px-3 py-2 text-[12px] font-semibold text-[#4c5147] transition hover:bg-[#f4ead8] hover:text-[#0b4c27]">{label}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" aria-label="Sign in" className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#d9c9aa] bg-white text-[#243b2a] transition hover:border-[#ba8c2d] hover:bg-[#fbf2e2]"><UserRound size={16}/></Link>
          <Link href={BOOK_HREF} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#d7a63f] px-4 text-xs font-bold text-[#183421] shadow-sm transition hover:bg-[#e4b958]"><CalendarDays size={13}/> Book Now <span aria-hidden>→</span></Link>
          <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#e0d4c0] lg:hidden" aria-label="Open menu" aria-haspopup="dialog" onClick={() => setOpen(true)}><Menu size={18}/></button>
        </div>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy={id} variant="drawer">
        <div className="flex h-16 items-center justify-between border-b border-[#eadfc9] px-5">
          <span id={id} className="sr-only">Menu</span><Logo name={name}/>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#f4ead8]"><X size={20}/></button>
        </div>
        <nav aria-label="Mobile" className="flex flex-col gap-1 px-3 py-4">
          {links.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-12 items-center rounded-xl px-3 font-display text-xl text-[#203a28] hover:bg-[#f4ead8]">{label}</Link>)}
          <Link href="/login" onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm text-[#606258] hover:bg-[#f4ead8]"><UserRound size={16}/> Sign in</Link>
          <Link href={BOOK_HREF} onClick={() => setOpen(false)} className="mt-2 inline-flex min-h-12 items-center justify-center rounded-full bg-[#07502a] px-5 text-sm font-semibold text-white">Book an appointment</Link>
        </nav>
      </Dialog>
    </header>
  );
}
