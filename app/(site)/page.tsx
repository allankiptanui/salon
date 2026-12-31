import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MapPin, Scissors, Store } from 'lucide-react';
import { Spotlight } from '@/components/home/motion';
import { BOOK_HREF } from '@/lib/site-const';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const DOORS = [
  { href: '/salon', icon: Scissors, tag: 'The salon', title: 'Visit Lilland Salon', text: 'See services and prices, meet the team and book your chair.', cta: 'Enter the salon', secondary: ['Book now', BOOK_HREF] },
  { href: '/marketplace', icon: Store, tag: 'The marketplace', title: 'Find an independent stylist', text: 'Browse independent hair, beauty and wellness professionals.', cta: 'Explore the marketplace', secondary: null }
] as const;

export default function Home() {
  return (
    <>
      <Spotlight>
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 md:pt-20">
          <p className="eyebrow animate-rise text-center">Hair, beauty and wellness</p>
          <h1 className="mx-auto mt-4 max-w-4xl text-balance text-center text-5xl font-semibold leading-[1.05] sm:text-6xl lg:text-7xl">
            {['Where', 'would', 'you', 'like', 'to', 'go?'].map((w, i) => <span key={w}><span className={`word ${i > 3 ? 'italic text-brand' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>{w}</span>{' '}</span>)}
          </h1>
          <ul className="mt-12 grid gap-6 md:grid-cols-2">
            {DOORS.map(({ href, icon: Icon, tag, title, text, cta, secondary }, i) => (
              <li key={href} className="door group relative flex animate-rise flex-col overflow-hidden rounded-t-[10rem] rounded-b-3xl border border-line bg-card p-6 pt-12 text-center shadow-soft sm:p-10 sm:pt-14" style={{ animationDelay: `${400 + i * 150}ms` }}>
                <span aria-hidden className="door-glow absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-champagne to-transparent" />
                <span aria-hidden className="relative mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-ink text-ink-fg transition duration-500 group-hover:rotate-12 group-hover:scale-110"><Icon size={38} /></span>
                <p className="eyebrow relative mt-6">{tag}</p>
                <h2 className="relative mt-2 text-3xl font-semibold sm:text-4xl">{title}</h2>
                <p className="relative mx-auto mt-3 max-w-sm text-muted">{text}</p>
                <div className="relative mt-auto flex flex-col gap-2 pt-8 sm:flex-row sm:justify-center">
                  <Link href={href} className="btn min-h-12">{cta} <ArrowRight size={16} aria-hidden className="transition group-hover:translate-x-1" /></Link>
                  {secondary && <Link href={secondary[1]} className="btn-ghost min-h-12">{secondary[0]}</Link>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Spotlight>

      <section aria-labelledby="pros" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="card flex flex-col items-center gap-6 !p-8 text-center md:flex-row md:text-left">
          <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-champagne text-brand"><MapPin size={26} /></span>
          <div className="flex-1">
            <p className="eyebrow">For marketplace professionals</p>
            <h2 id="pros" className="mt-1 text-3xl font-semibold">Work as a mobile or studio stylist</h2>
            <p className="mt-2 text-sm text-muted">Manage your own profile, services and bookings.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/professionals?mode=signup" className="btn min-h-12">Sign up</Link>
            <Link href="/professionals" className="btn-ghost min-h-12">Sign in</Link>
          </div>
        </div>
      </section>
    </>
  );
}
