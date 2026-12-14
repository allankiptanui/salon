import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowDown, ArrowUpRight, Sparkles } from 'lucide-react';
import { BOOK_HREF, getPublicSite } from '@/lib/site';
import { ServiceCatalogue } from '@/components/site/service-catalogue';
import { EmptyState } from '@/components/ui/empty-state';

export const revalidate = 300;
export const metadata: Metadata = {
  title: 'Services and prices',
  description: 'Explore Lilland Salon services, with clear prices and durations. Find your next beauty ritual and book online.',
  alternates: { canonical: '/services' }
};

export default async function Services() {
  const { services } = await getPublicSite(1);

  return (
    <div className="bg-[#faf6ed]">
      <section className="relative isolate overflow-hidden bg-[#0b4526] text-[#fffdf8]">
        <div aria-hidden className="absolute -right-24 -top-32 h-[28rem] w-[28rem] rounded-full border border-[#d6ad58]/20" />
        <div aria-hidden className="absolute -right-8 -top-16 h-[21rem] w-[21rem] rounded-full border border-[#d6ad58]/25" />
        <div aria-hidden className="absolute bottom-0 right-[16%] h-px w-64 bg-gradient-to-r from-transparent via-[#d6ad58]/70 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-5 py-14 sm:px-7 sm:py-16 lg:px-9 lg:py-[4.5rem]">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.25em] text-[#e0bb70]">
              <Sparkles size={13} /> Lilland Salon · The service menu
            </p>
            <h1 className="mt-5 max-w-3xl font-display text-[2.8rem] font-medium leading-[1.08] tracking-tight sm:text-6xl lg:text-[4.25rem]">
              Find your next
              <span className="block font-normal italic text-[#e5c47f]">beauty ritual.</span>
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-7 text-[#f4eee1]/85 sm:text-base">
              A little time set aside for you. Explore our beauty and grooming services, see the price and duration, then choose a time that fits your day.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={BOOK_HREF} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#d7aa4c] px-6 text-sm font-bold text-[#183a25] shadow-sm transition hover:bg-[#e7c16e]">
                Book an appointment <ArrowUpRight size={17} />
              </Link>
              <a href="#service-menu" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/35 px-6 text-sm font-semibold text-white transition hover:border-[#e5c47f] hover:bg-white/5">
                Explore services <ArrowDown size={15} />
              </a>
            </div>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-7 gap-y-2 border-t border-white/15 pt-5 text-[10px] font-medium uppercase tracking-[.16em] text-[#f1e8d6]/75 sm:mt-12">
            <span>Clear, upfront pricing</span>
            <span className="text-[#d7aa4c]">✦</span>
            <span>Time to plan your visit</span>
            <span className="text-[#d7aa4c]">✦</span>
            <span>Live appointment availability</span>
          </div>
        </div>
      </section>

      <div id="service-menu" className="scroll-mt-20">
        {services.length ? (
          <ServiceCatalogue services={services} />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-9">
            <EmptyState title="Our menu is being updated" text="Please check back shortly." />
          </div>
        )}
      </div>

      <section className="border-t border-[#e8dfcd] bg-[#f4ecdd]">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-7 lg:px-9">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#a87920]">Your Lilland moment</p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#173c27] sm:text-3xl">Ready when you are.</h2>
            <p className="mt-1 text-sm text-[#6f7065]">Choose your service, stylist and preferred appointment time.</p>
          </div>
          <Link href={BOOK_HREF} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#0b4b29] px-6 text-sm font-semibold text-white transition hover:bg-[#126137]">
            Book your visit <ArrowUpRight size={16} />
          </Link>
        </div>
      </section>
    </div>
  );
}
