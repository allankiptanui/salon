import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import {
  ArrowRight, CalendarDays, Clock3, Gem, Gift, Heart, Leaf, MapPin, Phone,
  Scissors, ShieldCheck, Sparkles
} from 'lucide-react';
import { BOOK_HREF, getPublicSite, mapsLink, telLink } from '@/lib/site';
import { duration, kes } from '@/lib/salon/format';
import { Photo } from '@/components/site/photo';
import { siteUrl } from '@/lib/site-url';

export const revalidate = 300;
export const metadata: Metadata = {
  title: 'Luxury hair, beauty and grooming in Nairobi',
  description: 'Discover thoughtful hair, beauty and grooming at Lilland Salon. Explore our services and book your appointment online.',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    title: 'Lilland Salon — Look beautiful. Feel confident.',
    description: 'Premium salon services in a relaxing, luxurious space.'
  }
};

const fallbackPositions = ['0% 0%', '100% 0%', '0% 100%', '100% 100%'];

function serviceImagePosition(name: string, index: number) {
  const value = name.toLowerCase();
  if (/(men|barber|beard|groom)/.test(value)) return '100% 0%';
  if (/(facial|skin|spa)/.test(value)) return '0% 100%';
  if (/(nail|mani|pedi)/.test(value)) return '100% 100%';
  if (/(hair|braid|weav|loc|style|cut)/.test(value)) return '0% 0%';
  return fallbackPositions[index % fallbackPositions.length];
}

export default async function Home() {
  const { settings: s, services } = await getPublicSite(8);
  const servicePriority = (name: string) => {
    const value = name.toLowerCase();
    if (/(hair|braid|weav|loc|style|cut)/.test(value)) return 0;
    if (/(men|barber|beard|groom)/.test(value)) return 1;
    if (/(facial|skin|spa)/.test(value)) return 2;
    if (/(nail|mani|pedi)/.test(value)) return 3;
    return 4;
  };
  const featuredServices = [...services].sort((a, b) => servicePriority(a.name) - servicePriority(b.name) || services.indexOf(a) - services.indexOf(b)).slice(0, 4);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    name: s.salonName,
    url: siteUrl(),
    ...(s.phone && { telephone: s.phone }),
    ...(s.address && { address: s.address }),
    ...(s.openingHours && { openingHours: s.openingHours }),
    image: siteUrl() + '/images/lilland-salon-hero.webp'
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />

      <section className="lilland-home-hero relative isolate overflow-hidden bg-[#fbf6e9]">
        <Image
          src="/images/lilland-salon-hero.webp"
          alt="Lilland Salon beauty experience in an elegant emerald and gold salon"
          fill
          priority
          sizes="100vw"
          className="object-cover object-[68%_38%]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#fbf6e9_0%,rgba(251,246,233,.99)_26%,rgba(251,246,233,.91)_41%,rgba(251,246,233,.48)_56%,rgba(251,246,233,.02)_79%)]" aria-hidden />
        <div className="relative mx-auto flex min-h-[21rem] max-w-7xl items-center px-5 py-8 sm:min-h-[22rem] sm:px-8 lg:min-h-[22.5rem] lg:px-10">
          <div className="max-w-[34rem]">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#d8b45e]/65 bg-[#f2e1b8] px-4 py-1.5 text-[11px] font-semibold tracking-wide text-[#4d3d1e] shadow-sm">
              <Sparkles size={14} className="text-[#a77518]" aria-hidden /> Luxury Beauty &amp; Grooming
            </span>
            <h1 className="mt-5 font-display text-[2.8rem] font-semibold leading-[.98] tracking-tight text-[#103520] sm:text-5xl lg:text-[3.75rem]">
              Look Beautiful.<br />Feel Confident.
            </h1>
            <p className="mt-4 max-w-[25rem] text-[13px] leading-5 text-[#4f554c] sm:text-sm sm:leading-6">
              Premium salon services designed to bring out your natural beauty — in a relaxing, luxurious space.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href={BOOK_HREF} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#07502a] px-5 text-xs font-semibold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#0b6336] sm:text-sm">
                <CalendarDays size={15} aria-hidden /> Book an Appointment <ArrowRight size={16} aria-hidden />
              </Link>
              <Link href="/services" className="inline-flex min-h-11 items-center rounded-full border border-[#98732f] bg-white/70 px-5 text-xs font-semibold text-[#1b3324] transition hover:bg-white sm:text-sm">
                Explore Services
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2.5 text-[10px] font-medium text-[#39443a] sm:text-[11px]">
              <li className="inline-flex items-center gap-2"><Gem size={17} className="text-[#bd891d]" aria-hidden /> Premium Quality</li>
              <li className="inline-flex items-center gap-2"><ShieldCheck size={17} className="text-[#bd891d]" aria-hidden /> Trusted &amp; Professional</li>
              <li className="inline-flex items-center gap-2"><Heart size={17} className="text-[#bd891d]" aria-hidden /> Your Beauty, Our Priority</li>
            </ul>
          </div>
        </div>
        <div className="pointer-events-none absolute -bottom-8 left-[-3rem] h-14 w-[62%] rounded-[50%] border-t-[5px] border-[#c99b34]/90" aria-hidden />
      </section>

      <section id="services" className="mx-auto max-w-7xl scroll-mt-20 px-4 pb-5 pt-7 sm:px-6 lg:px-9 lg:pt-8">
        <div className="mb-5 text-center">
          <div className="flex items-center justify-center gap-4">
            <span className="h-px w-14 bg-[#c79427]" aria-hidden />
            <h2 className="font-display text-[1.7rem] font-semibold leading-tight text-[#123b26] sm:text-3xl">Our Services</h2>
            <span className="h-px w-14 bg-[#c79427]" aria-hidden />
          </div>
          <p className="mt-1 text-xs text-[#656457] sm:text-[13px]">Expert care. Exceptional results.</p>
        </div>

        {services.length ? (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-3.5">
            {featuredServices.map((service, index) => (
              <li key={service.id} className="group min-w-0 overflow-hidden rounded-[1.05rem] border border-[#e8dfce] bg-[#fffdf8] shadow-[0_3px_13px_rgba(48,39,20,.075)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_10px_22px_rgba(48,39,20,.12)]">
                <Link href={BOOK_HREF} className="block h-full">
                  <div className="relative aspect-[1.62/1] overflow-hidden bg-[#eee4d2]">
                    {service.image ? (
                      <Photo src={service.image} alt={service.name} sizes="(min-width:768px) 23vw, 48vw" className="h-full w-full transition duration-500 group-hover:scale-105" />
                    ) : (
                      <div
                        role="img"
                        aria-label={service.name}
                        className="h-full w-full bg-no-repeat transition duration-500 group-hover:scale-105"
                        style={{
                          backgroundImage: "url('/images/lilland-service-atlas.webp')",
                          backgroundSize: '200% 200%',
                          backgroundPosition: serviceImagePosition(service.name, index)
                        }}
                      />
                    )}
                  </div>
                  <div className="flex min-h-[6.5rem] items-center justify-between gap-2 px-3 py-3 sm:px-3.5">
                    <div className="min-w-0">
                      <h3 className="font-display text-[14px] font-semibold leading-tight text-[#172e20] sm:text-[15px]">{service.name}</h3>
                      {service.description && <p className="mt-1 line-clamp-2 text-[10px] leading-[1.45] text-[#777568] sm:text-[11px]">{service.description}</p>}
                      <p className="mt-2 text-[11px] font-bold text-[#084a27] sm:text-xs">
                        {kes(service.price)} <span className="font-normal text-[#777568]">· {duration(service.durationMin)}</span>
                      </p>
                    </div>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#c9942b] text-white transition group-hover:bg-[#0a4a28]" aria-hidden>
                      <ArrowRight size={14}/>
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-2xl border border-line bg-card px-6 py-8 text-center">
            <p className="font-display text-xl font-semibold">Our service menu is being refreshed.</p>
            <p className="mt-2 text-sm text-muted">Please contact the salon for assistance.</p>
          </div>
        )}
      </section>

      <section id="about" className="scroll-mt-20 px-4 pb-1 pt-2 sm:px-6 lg:px-9">
        <div className="mx-auto grid max-w-7xl overflow-hidden rounded-[1.35rem] border border-[#e4d9c4] bg-[#fffdf8] shadow-[0_4px_16px_rgba(48,39,20,.075)] md:grid-cols-[.78fr_1.25fr_.72fr]">
          <div className="relative min-h-[8.8rem] sm:min-h-[10rem]">
            <Image
              src="/images/lilland-about-interior.webp"
              alt="Warm Lilland Salon interior with emerald styling chairs and gold-framed mirrors"
              fill
              sizes="(min-width:768px) 26vw, 100vw"
              className="object-cover object-[12%_center]"
            />
          </div>
          <div className="flex flex-col justify-center px-5 py-5 sm:px-7">
            <p className="text-[9px] font-semibold uppercase tracking-[.2em] text-[#b37c15]">A Little About Us</p>
            <h2 className="mt-1.5 font-display text-[1.65rem] font-semibold leading-tight text-[#123b26] sm:text-2xl">About {s.salonName}</h2>
            <p className="mt-2 max-w-xl text-[11px] leading-[1.6] text-[#646358] sm:text-xs">
              We are a premier beauty destination committed to helping you look and feel your best. With expert stylists, premium products and a relaxing atmosphere, you’re in the right place.
            </p>
            <Link href="/services" className="mt-3 inline-flex min-h-8 w-fit items-center gap-2 rounded-full bg-[#07502a] px-4 text-[10px] font-semibold text-white transition hover:bg-[#0b6336]">
              Learn More <ArrowRight size={13}/>
            </Link>
          </div>
          <div className="flex flex-col justify-center gap-2.5 bg-[#064522] px-4 py-4 text-white sm:px-5">
            {[
              { icon: Scissors, title: 'Expert Stylists', text: 'Care in every detail' },
              { icon: Leaf, title: 'Premium Products', text: 'Thoughtfully selected' },
              { icon: Heart, title: 'Personal Attention', text: 'Your look, your way' }
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#d5ad59]/70 text-[#e5bd64]">
                  <Icon size={16}/>
                </span>
                <div>
                  <p className="font-display text-[13px] font-semibold leading-tight">{title}</p>
                  <p className="mt-0.5 text-[9px] text-white/70">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-7 pt-4 sm:px-6 lg:px-9">
        <div className="relative flex flex-col items-center justify-between gap-3 overflow-hidden rounded-[1.1rem] bg-[#064522] px-5 py-4 text-white shadow-[0_7px_20px_rgba(6,69,34,.18)] sm:flex-row sm:px-7">
          <div className="pointer-events-none absolute -left-8 -top-10 h-32 w-32 rounded-full border border-white/10" aria-hidden/>
          <div className="relative flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#e8bd62]"><Gift size={23}/></span>
            <div>
              <p className="font-display text-lg font-semibold sm:text-xl">Make time for yourself at Lilland Salon.</p>
              <p className="mt-0.5 text-[10px] text-white/75 sm:text-xs">Choose your service and book your next beauty moment.</p>
            </div>
          </div>
          <Link href={BOOK_HREF} className="relative inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-[#d9aa43] px-5 text-xs font-bold text-[#18301e] transition hover:bg-[#e8be68]">
            Book Now <ArrowRight size={15}/>
          </Link>
        </div>
      </section>

      <section id="visit" className="sr-only" aria-label="Salon contact information">
        {s.phone && <a href={telLink(s.phone)}>{s.phone}</a>}
        {s.address && <a href={mapsLink(s.address)}>{s.address}</a>}
        {s.openingHours && <span>{s.openingHours}</span>}
      </section>
    </>
  );
}
