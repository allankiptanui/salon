'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Clock3, Scissors, Sparkles } from 'lucide-react';
import { Photo } from '@/components/site/photo';
import type { PublicService } from '@/lib/site';
import { duration, kes } from '@/lib/salon/format';
import { BOOK_HREF } from '@/lib/site-const';

const CATEGORIES = ['All services', 'Hair', 'Barbering', 'Skin'] as const;
type Category = (typeof CATEGORIES)[number];

function categoryFor(name: string): Exclude<Category, 'All services'> {
  const value = name.toLowerCase();
  if (/(beard|barber|shav|groom)/.test(value)) return 'Barbering';
  if (/(facial|skin|wax|makeup|thread|brow|lash)/.test(value)) return 'Skin';
  return 'Hair';
}

export function ServiceCatalogue({ services }: { services: PublicService[] }) {
  const [activeCategory, setActiveCategory] = useState<Category>('All services');
  const categorized = useMemo(
    () => services.map((service) => ({ ...service, category: categoryFor(service.name) })),
    [services]
  );
  const visibleServices = activeCategory === 'All services'
    ? categorized
    : categorized.filter((service) => service.category === activeCategory);

  return (
    <section className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 sm:pb-20 lg:px-9">
      <div className="flex flex-col gap-5 border-b border-[#e8dfcd] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#a87920]">The service menu</p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#173c27] sm:text-4xl">Made for your moment.</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#6f7065]">Explore thoughtful beauty and grooming services, with clear prices and time to plan your visit.</p>
        </div>
        <p className="text-xs font-medium text-[#747367]" aria-live="polite">
          {visibleServices.length} {visibleServices.length === 1 ? 'service' : 'services'} {activeCategory === 'All services' ? 'available' : 'in ' + activeCategory}
        </p>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter services by category">
        {CATEGORIES.map((category) => {
          const selected = category === activeCategory;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={selected}
              onClick={() => setActiveCategory(category)}
              className={selected
                ? 'inline-flex min-h-10 items-center rounded-full border border-[#0b4b29] bg-[#0b4b29] px-4 text-xs font-semibold text-white shadow-sm'
                : 'inline-flex min-h-10 items-center rounded-full border border-[#ded3bd] bg-[#fffdf8] px-4 text-xs font-semibold text-[#4e594d] transition hover:border-[#b88a2a] hover:bg-[#f8f0e2]'}
            >
              {category}
            </button>
          );
        })}
      </div>

      {visibleServices.length ? (
        <div className="mt-7 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visibleServices.map((service, index) => (
            <article key={service.id} className="group flex h-full flex-col overflow-hidden rounded-[1.35rem] border border-[#e8dfcd] bg-[#fffdf8] shadow-[0_5px_24px_rgba(55,45,24,.055)] transition duration-300 hover:-translate-y-1 hover:border-[#c9ab70] hover:shadow-[0_14px_34px_rgba(55,45,24,.10)]">
              <div className="relative">
                <Photo
                  src={service.image}
                  alt={service.name}
                  sizes="(min-width: 1280px) 370px, (min-width: 640px) 50vw, 100vw"
                  className="aspect-[5/3] w-full"
                  priority={index < 3}
                />
                <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-[#fffdf8]/95 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.12em] text-[#31503a] shadow-sm backdrop-blur">
                  {service.category === 'Skin' ? <Sparkles size={11} /> : <Scissors size={11} />}
                  {service.category}
                </span>
              </div>

              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <h3 className="font-display text-[1.55rem] font-semibold leading-tight text-[#193b28]">{service.name}</h3>
                <p className="mt-2 min-h-[2.75rem] text-sm leading-6 text-[#747367]">
                  {service.description || 'Thoughtful care, tailored to you.'}
                </p>

                <div className="mt-5 flex items-end justify-between gap-3 border-t border-[#eee5d7] pt-4">
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-[.17em] text-[#8a806d]">From</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold text-[#0b4b29]">{kes(service.price)}</p>
                  </div>
                  <p className="mb-1 inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#696e61]">
                    <Clock3 size={14} className="text-[#a77a20]" />
                    {duration(service.durationMin)}
                  </p>
                </div>

                <Link href={BOOK_HREF} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0b4b29] px-5 text-sm font-semibold text-white transition hover:bg-[#126137] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b88a2a]">
                  Book this service <ArrowUpRight size={16} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-7 rounded-2xl border border-dashed border-[#d9cdb6] bg-[#fffdf8] px-6 py-12 text-center">
          <p className="font-display text-2xl font-semibold text-[#193b28]">More services coming soon</p>
          <p className="mt-2 text-sm text-[#747367]">There are no services in this category just yet.</p>
          <button type="button" onClick={() => setActiveCategory('All services')} className="mt-5 text-sm font-semibold text-[#0b4b29] underline decoration-[#bd9134] underline-offset-4">View all services</button>
        </div>
      )}
    </section>
  );
}
