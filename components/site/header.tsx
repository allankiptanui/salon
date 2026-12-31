'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { ThemeSwitch } from '@/components/site/theme-switch';
import { Logo } from '@/components/ui/logo';
import { Dialog } from '@/components/ui/dialog';
import { BOOK_HREF } from '@/lib/site-const';

const LINKS = [['/salon', 'Salon'], ['/marketplace', 'Marketplace'], ['/services', 'Services'], ['/salon#team', 'Team'], ['/gallery', 'Gallery'], ['/salon#visit', 'Visit us'], ['/professionals', 'For pros']] as const;

export function SiteHeader({ name, hasTeam, hasGallery }: { name: string; hasTeam: boolean; hasGallery: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const onFrontDoor = usePathname() === '/';
  const links = LINKS.filter(([h]) => !onFrontDoor || ['/salon', '/marketplace', '/professionals'].includes(h)).filter(([h]) => (h === '/salon#team' ? hasTeam : h === '/gallery' ? hasGallery : true));
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={`${name} home`}><span className="sm:hidden"><Logo compact /></span><span className="hidden sm:inline"><Logo name={name} /></span></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {links.map(([h, l]) => <Link key={h} href={h} className="rounded-full whitespace-nowrap px-3 py-2 text-sm text-muted transition hover:bg-champagne hover:text-fg">{l}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeSwitch />
          <Link href="/login" className="hidden px-3 text-sm text-muted hover:text-fg sm:inline">Sign in</Link>
          <Link href={BOOK_HREF} className="btn btn-sm">Book now</Link>
          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line lg:hidden" aria-label="Open menu" aria-haspopup="dialog" onClick={() => setOpen(true)}><Menu size={18} aria-hidden /></button>
        </div>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy={id} variant="drawer">
        <div className="flex h-16 items-center justify-between px-5">
          <span id={id} className="sr-only">Menu</span><Logo name={name} />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne"><X size={20} aria-hidden /></button>
        </div>
        <nav aria-label="Mobile" className="flex flex-col gap-1 px-3">
          {links.map(([h, l]) => <Link key={h} href={h} onClick={() => setOpen(false)} className="flex min-h-12 items-center rounded-xl px-3 font-display text-xl hover:bg-champagne">{l}</Link>)}
          <Link href="/login" onClick={() => setOpen(false)} className="flex min-h-12 items-center rounded-xl px-3 text-sm text-muted hover:bg-champagne">Sign in</Link>
        </nav>
      </Dialog>
    </header>
  );
}
