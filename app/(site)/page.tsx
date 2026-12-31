import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import { Spotlight } from '@/components/home/motion';
import { BOOK_HREF } from '@/lib/site-const';
import { getPublicSite } from '@/lib/site';
import { SalonScene, MarketScene } from '@/components/home/door-art';
import { LookFinder } from '@/components/home/look-finder';
import { Journey } from '@/components/home/journey';
import { Reveal } from '@/components/home/motion';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const DOORS = [
  { href: '/salon', scene: SalonScene, tag: 'The salon', title: 'Visit Lilland Salon', text: 'See services and prices, meet the team and book your chair.', cta: 'Enter the salon', secondary: ['Book now', BOOK_HREF] },
  { href: '/marketplace', scene: MarketScene, tag: 'The marketplace', title: 'Find an independent stylist', text: 'Browse independent hair, beauty and wellness professionals.', cta: 'Explore the marketplace', secondary: null }
] as const;

export const revalidate = 300;

export default async function Home() {
  const { services } = await getPublicSite(1);
  return (
    <>
      <Spotlight>
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 md:pt-20">
          <p className="eyebrow animate-rise text-center">Hair, beauty and wellness</p>
          <h1 className="mx-auto mt-4 max-w-4xl text-balance text-center text-5xl font-semibold leading-[1.05] sm:text-6xl lg:text-7xl">
            {['Where', 'would', 'you', 'like', 'to', 'go?'].map((w, i) => <span key={w}><span className={`word ${i > 3 ? 'italic text-brand' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>{w}</span>{' '}</span>)}
          </h1>
          <ul className="mt-12 grid gap-6 md:grid-cols-2">
            {DOORS.map(({ href, scene: Scene, tag, title, text, cta, secondary }, i) => (
              <li key={href} className="door group relative flex animate-rise flex-col overflow-hidden rounded-t-[10rem] rounded-b-3xl border border-line bg-card p-6 pt-12 text-center shadow-soft sm:p-10 sm:pt-14" style={{ animationDelay: `${400 + i * 150}ms` }}>
                <span aria-hidden className="door-glow absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-champagne to-transparent" />
                <div className="relative"><Scene /></div>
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

      {services.length > 0 && (
        <section aria-labelledby="finder" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <Reveal>
            <div className="mb-8 text-center"><p className="eyebrow">Not sure yet?</p><h2 id="finder" className="mt-2 text-4xl font-semibold sm:text-5xl">Find my look</h2></div>
            <LookFinder services={services} />
          </Reveal>
        </section>
      )}

      <section aria-labelledby="journey" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <p className="eyebrow">From idea to chair</p><h2 id="journey" className="mb-6 mt-2 text-4xl font-semibold sm:text-5xl">Your visit, step by step</h2>
        <Journey />
      </section>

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
