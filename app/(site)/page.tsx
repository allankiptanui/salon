import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import {
  ArrowRight, CalendarDays, Clock3, Gem, Heart, MapPin, Phone,
  ShieldCheck, Sparkles, Gift, Scissors, Leaf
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

export default async function Home() {
  const { settings: s, services, photos } = await getPublicSite(12);
  const hasVisit = !!(s.address || s.phone || s.openingHours);
  const galleryItems = photos.length
    ? photos.slice(0, 5).map((photo) => ({ id: photo.id, url: photo.url, alt: photo.alt }))
    : services.filter((service) => service.image).slice(0, 5).map((service) => ({ id: service.id, url: service.image!, alt: service.name }));
  const highlights = [
    { icon: ShieldCheck, title: 'Trusted & professional' },
    { icon: Gem, title: 'Premium quality' },
    { icon: Heart, title: 'Your beauty, our priority' }
  ];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    name: s.salonName,
    url: siteUrl(),
    ...(s.phone && { telephone: s.phone }),
    ...(s.address && { address: s.address }),
    ...(s.openingHours && { openingHours: s.openingHours })
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <section className="lilland-home-hero relative isolate overflow-hidden">
        <Image src="/images/lilland-salon-hero.webp" alt="A Lilland Salon client enjoying a polished beauty experience" fill priority sizes="100vw" className="object-cover object-[68%_38%]" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#fbf6e9_0%,rgba(251,246,233,.98)_29%,rgba(251,246,233,.78)_47%,rgba(251,246,233,.04)_78%)]" />
        <div className="relative mx-auto flex min-h-[25rem] max-w-7xl items-center px-5 py-12 sm:min-h-[28rem] sm:px-8 lg:min-h-[30rem] lg:px-10">
          <div className="max-w-[34rem]">
            <span className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-[#f5e6c6] px-4 py-2 text-xs font-semibold text-[#493819] shadow-sm">
              <Sparkles size={14} className="text-[#a77518]" aria-hidden /> Luxury Beauty &amp; Grooming
            </span>
            <h1 className="mt-6 font-display text-5xl font-semibold leading-[.99] tracking-tight text-[#102f20] sm:text-6xl lg:text-[4.65rem]">Look Beautiful.<br />Feel Confident.</h1>
            <p className="mt-5 max-w-md text-sm leading-6 text-[#4c5048] sm:text-base">Premium salon services designed to bring out your natural beauty — in a relaxing, luxurious space.</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={BOOK_HREF} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#064522] px-5 text-sm font-semibold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#0b5a2d]">
                <CalendarDays size={16} aria-hidden /> Book an Appointment <ArrowRight size={17} aria-hidden />
              </Link>
              <Link href="/services" className="inline-flex min-h-12 items-center rounded-full border border-[#946d2b] bg-white/65 px-5 text-sm font-semibold text-[#1b3324] transition hover:bg-white">Explore Services</Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-3 text-[11px] font-semibold text-[#374137] sm:text-xs">
              {highlights.map(({ icon: Icon, title }) => <li key={title} className="inline-flex items-center gap-2"><Icon size={19} className="text-[#bd891d]" aria-hidden />{title}</li>)}
            </ul>
          </div>
        </div>
        <div className="pointer-events-none absolute -bottom-7 left-[-2rem] h-14 w-[55%] rounded-[50%] border-t-[5px] border-[#c99b34] opacity-80" aria-hidden />
      </section>

      <section id="services" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-9 sm:px-6 lg:px-9">
        <div className="mb-7 text-center">
          <div className="flex items-center justify-center gap-4">
            <span className="h-px w-16 bg-[#c79427]" />
            <h2 className="font-display text-3xl font-semibold text-[#123b26] sm:text-4xl">Our Services</h2>
            <span className="h-px w-16 bg-[#c79427]" />
          </div>
          <p className="mt-1 text-sm text-[#606258]">Expert care. Exceptional results.</p>
        </div>
        {services.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {services.slice(0, 4).map((service) => (
              <li key={service.id} className="group overflow-hidden rounded-2xl border border-[#e8dfce] bg-[#fffdf8] shadow-[0_4px_16px_rgba(48,39,20,.08)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_12px_28px_rgba(48,39,20,.13)]">
                <Link href={BOOK_HREF} className="block">
                  <div className="relative aspect-[16/10] overflow-hidden bg-[#eee4d2]">
                    {service.image ? <Photo src={service.image} alt={service.name} sizes="(min-width:1280px) 25vw, (min-width:640px) 50vw, 100vw" className="h-full w-full transition duration-500 group-hover:scale-105" /> : <div className="flex h-full items-center justify-center text-[#bd891d]"><Scissors size={34}/></div>}
                  </div>
                  <div className="flex min-h-[7.7rem] items-center justify-between gap-2 px-3.5 py-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-semibold leading-tight text-[#172e20]">{service.name}</h3>
                      {service.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#777568]">{service.description}</p>}
                      <p className="mt-2 text-xs font-bold text-[#084a27]">{kes(service.price)} <span className="font-normal text-[#777568]">· {duration(service.durationMin)}</span></p>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#c9942b] text-white transition group-hover:bg-[#0a4a28]"><ArrowRight size={16}/></span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-2xl border border-line bg-card px-6 py-10 text-center"><p className="font-display text-xl font-semibold">Our service menu is being refreshed.</p><p className="mt-2 text-sm text-muted">Please contact the salon for assistance.</p></div>
        )}
      </section>

      <section id="about" className="scroll-mt-20 px-4 pb-2 sm:px-6 lg:px-9">
        <div className="mx-auto grid max-w-7xl overflow-hidden rounded-[1.6rem] border border-[#e4d9c4] bg-[#fffdf8] shadow-[0_5px_20px_rgba(48,39,20,.08)] md:grid-cols-[.78fr_1.25fr_.68fr]">
          <div className="relative min-h-[13rem] md:min-h-[15rem]">
            <Image src="/images/lilland-booking-hero.webp" alt="The warm, elegant Lilland Salon interior" fill sizes="(min-width:768px) 28vw, 100vw" className="object-cover" />
          </div>
          <div className="flex flex-col justify-center px-6 py-6 sm:px-8">
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#b37c15]">A little about us</p>
            <h2 className="mt-2 font-display text-3xl font-semibold leading-tight text-[#123b26]">About {s.salonName}</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#646358]">We are more than a salon — we are your beauty partner. Our team is dedicated to helping you look and feel your best with thoughtful care, modern techniques and a relaxing atmosphere.</p>
            <Link href="/services" className="mt-4 inline-flex min-h-10 w-fit items-center gap-2 rounded-full bg-[#07502a] px-5 text-xs font-semibold text-white transition hover:bg-[#0b6336]">Learn More <ArrowRight size={15}/></Link>
          </div>
          <div className="flex flex-col justify-center gap-3 bg-[#064522] px-5 py-6 text-white">
            {[
              { icon: Scissors, title: 'Expert stylists', text: 'Care in every detail' },
              { icon: Leaf, title: 'Premium products', text: 'Thoughtfully selected' },
              { icon: Heart, title: 'Personal attention', text: 'Your look, your way' }
            ].map(({icon:Icon,title,text}) => (
              <div key={title} className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d5ad59]/70 text-[#e5bd64]"><Icon size={20}/></span>
                <div><p className="font-display text-base font-semibold">{title}</p><p className="text-[11px] text-white/70">{text}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {galleryItems.length > 0 && (
        <section id="gallery" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-9 sm:px-6 lg:px-9">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#b37c15]">A glimpse of our artistry</p><h2 className="mt-1 font-display text-2xl font-semibold text-[#123b26]">Our Gallery</h2></div>
            <Link href="/gallery" className="text-xs font-semibold text-[#0a522b] underline decoration-[#c99b34] underline-offset-4">View gallery <ArrowRight size={13} className="inline"/></Link>
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {galleryItems.map((item) => <li key={item.id} className="overflow-hidden rounded-xl border border-[#e8dfce] bg-card"><Photo src={item.url} alt={item.alt} sizes="(min-width:640px) 20vw, 50vw" className="aspect-[4/3] transition duration-500 hover:scale-105"/></li>)}
          </ul>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 pb-8 pt-5 sm:px-6 lg:px-9">
        <div className="relative flex flex-col items-center justify-between gap-4 overflow-hidden rounded-2xl bg-[#064522] px-6 py-5 text-white shadow-[0_8px_24px_rgba(6,69,34,.2)] sm:flex-row sm:px-8">
          <div className="pointer-events-none absolute -left-8 -top-12 h-36 w-36 rounded-full border border-white/10" aria-hidden/>
          <div className="relative flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#e8bd62]"><Gift size={27}/></span>
            <div><p className="font-display text-xl font-semibold sm:text-2xl">Book today and make time for yourself.</p><p className="mt-0.5 text-xs text-white/75">Your next great look starts with a Lilland moment.</p></div>
          </div>
          <Link href={BOOK_HREF} className="relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-[#d9aa43] px-6 text-sm font-bold text-[#18301e] transition hover:bg-[#e8be68]">Book Now <ArrowRight size={16}/></Link>
        </div>
      </section>

      {hasVisit && (
        <section id="visit" className="mx-auto max-w-7xl scroll-mt-20 px-4 pb-10 sm:px-6 lg:px-9">
          <div className="grid gap-3 sm:grid-cols-3">
            {s.phone && <a href={telLink(s.phone)} className="flex items-center gap-3 rounded-xl border border-[#e8dfce] bg-card p-4"><Phone size={19} className="text-[#bd891d]"/><span><b className="block text-xs text-[#203a28]">Call the salon</b><span className="text-xs text-muted">{s.phone}</span></span></a>}
            {s.address && <a href={mapsLink(s.address)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-[#e8dfce] bg-card p-4"><MapPin size={19} className="text-[#bd891d]"/><span><b className="block text-xs text-[#203a28]">Find us</b><span className="text-xs text-muted">{s.address}</span></span></a>}
            {s.openingHours && <div className="flex items-center gap-3 rounded-xl border border-[#e8dfce] bg-card p-4"><Clock3 size={19} className="text-[#bd891d]"/><span><b className="block text-xs text-[#203a28]">Opening hours</b><span className="text-xs text-muted">{s.openingHours}</span></span></div>}
          </div>
        </section>
      )}
    </>
  );
}
