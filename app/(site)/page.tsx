import Link from 'next/link';
import type { Metadata } from 'next';
import {
  ArrowRight, CalendarDays, Clock, Gem, Heart, MapPin, Phone,
  ShieldCheck, Sparkles, Tag
} from 'lucide-react';
import { BOOK_HREF, getPublicSite, mapsLink, telLink } from '@/lib/site';
import { duration, kes } from '@/lib/salon/format';
import { Photo } from '@/components/site/photo';
import { Logo } from '@/components/ui/logo';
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
  const { settings: s, services, stylists, photos } = await getPublicSite(8);
  const hero = photos[0] ?? null;
  const hasVisit = !!(s.address || s.phone || s.openingHours);
  const highlights = [
    { icon: ShieldCheck, title: 'Trusted professionals', text: 'Thoughtful service from a team that puts your experience first.' },
    { icon: Gem, title: 'Quality in every detail', text: 'A considered approach to your look, comfort and care.' },
    { icon: Heart, title: 'Your beauty, our priority', text: 'A welcoming space to pause, refresh and feel your best.' }
  ];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    name: s.salonName,
    url: siteUrl(),
    ...(s.phone && { telephone: s.phone }),
    ...(s.address && { address: s.address }),
    ...(s.openingHours && { openingHours: s.openingHours }),
    ...(hero && { image: hero.url })
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />

      <section className="relative overflow-hidden border-b border-line bg-[linear-gradient(110deg,rgb(var(--bg))_0%,rgb(var(--champagne)/.48)_54%,rgb(var(--bg))_100%)]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 md:min-h-[34rem] md:grid-cols-[.95fr_1.05fr] md:gap-8 md:py-14 lg:px-8">
          <div className="relative z-10 py-4 md:py-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-card/80 px-4 py-2 text-xs font-medium tracking-wide text-brand shadow-sm">
              <Sparkles size={15} className="text-gold" aria-hidden /> Luxury beauty &amp; grooming
            </span>
            <h1 className="mt-7 max-w-2xl text-5xl font-semibold leading-[1.02] tracking-tight text-fg sm:text-6xl lg:text-7xl">
              Look Beautiful.<br /><em className="font-medium text-brand">Feel Confident.</em>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg">
              Premium salon services designed to bring out your natural beauty — in a relaxing, luxurious space.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={BOOK_HREF} className="btn min-h-12 gap-2 px-6">
                <CalendarDays size={17} aria-hidden /> Book an appointment <ArrowRight size={17} aria-hidden />
              </Link>
              <Link href="/services" className="btn-ghost min-h-12 px-6">Explore services</Link>
            </div>
            <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-xs font-medium text-muted sm:text-sm">
              {highlights.map(({ icon: Icon, title }) => (
                <li key={title} className="inline-flex items-center gap-2"><Icon size={18} className="text-gold" aria-hidden />{title}</li>
              ))}
            </ul>
          </div>
          <div className="relative mx-auto w-full max-w-2xl md:pl-4">
            <div className="absolute -right-5 -top-5 hidden h-28 w-28 rounded-full border border-gold/50 md:block" aria-hidden />
            <div className="relative overflow-hidden rounded-[2rem] border border-line bg-champagne shadow-lifted">
              {hero ? (
                <Photo src={hero.url} alt={hero.alt} sizes="(min-width:768px) 52vw, 100vw" priority className="aspect-[5/4] min-h-[19rem] md:aspect-[1.12/1]" />
              ) : (
                <div className="flex aspect-[5/4] min-h-[19rem] flex-col items-center justify-center gap-5 bg-[radial-gradient(circle_at_70%_20%,rgb(var(--gold)/.2),transparent_38%),linear-gradient(145deg,rgb(var(--champagne)),rgb(var(--bg)))] md:aspect-[1.12/1]">
                  <div className="scale-[1.8]"><Logo compact /></div>
                  <p className="font-display text-2xl text-brand">{s.salonName}</p>
                </div>
              )}
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-4 rounded-2xl border border-white/30 bg-card/90 p-4 shadow-lg backdrop-blur">
                <div><p className="font-display text-lg font-semibold text-fg">A moment for you</p><p className="mt-0.5 text-xs text-muted">Discover your Lilland experience</p></div>
                <Link href={BOOK_HREF} aria-label="Book an appointment" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg transition hover:opacity-90"><ArrowRight size={19} /></Link>
              </div>
            </div>
            <span className="absolute -bottom-5 -left-5 -z-0 h-24 w-24 rounded-full border border-gold/50" aria-hidden />
          </div>
        </div>
      </section>

      <section id="services" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
          <div><p className="eyebrow">The Lilland experience</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Our Services</h2><p className="mt-2 text-muted">Expert care. Exceptional results.</p></div>
          <Link href="/services" className="inline-flex items-center gap-2 text-sm font-medium text-brand underline decoration-gold underline-offset-4 hover:gap-3">View all services <ArrowRight size={16} /></Link>
        </div>
        {services.length ? (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {services.slice(0, 4).map((v) => (
              <li key={v.id} className="group overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-lifted">
                <div className="grid min-h-44 grid-cols-[38%_1fr] sm:grid-cols-1">
                  <Photo src={v.image} alt={v.name} sizes="(min-width:1280px) 25vw, (min-width:640px) 50vw, 38vw" className="h-full min-h-44 sm:aspect-[16/10] sm:min-h-0" />
                  <div className="flex min-w-0 flex-col p-4 sm:p-5">
                    <h3 className="text-xl font-semibold leading-tight">{v.name}</h3>
                    {v.description && <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted">{v.description}</p>}
                    <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-5">
                      <div><p className="text-xs text-muted">{duration(v.durationMin)}</p><p className="mt-1 text-sm font-semibold text-brand">{kes(v.price)}</p></div>
                      <Link href={BOOK_HREF} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:gap-2">Book now <ArrowRight size={14} /></Link>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-2xl border border-line bg-card px-6 py-10 text-center"><p className="font-display text-xl font-semibold">Our service menu is being refreshed.</p><p className="mt-2 text-sm text-muted">Please check back soon or contact the salon for assistance.</p></div>
        )}
      </section>

      <section id="about" className="scroll-mt-24 bg-champagne/35 py-16 lg:py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 md:grid-cols-[.8fr_1.2fr] md:items-center lg:px-8">
          <div><p className="eyebrow">Why Lilland</p><h2 className="mt-2 max-w-md text-4xl font-semibold sm:text-5xl">Beauty is in the experience.</h2><p className="mt-4 max-w-md leading-7 text-muted">From the moment you arrive to the finishing touch, enjoy considered care in a space created to help you feel refreshed and confident.</p><Link href={BOOK_HREF} className="btn mt-7">Make time for yourself <ArrowRight size={16} /></Link></div>
          <ul className="grid gap-4 sm:grid-cols-3">
            {highlights.map(({ icon: Icon, title, text }) => <li key={title} className="rounded-2xl border border-line bg-card p-5 shadow-sm"><span className="mb-5 flex h-11 w-11 items-center justify-center rounded-full bg-champagne text-brand"><Icon size={20} /></span><h3 className="text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{text}</p></li>)}
          </ul>
        </div>
      </section>

      {stylists.length > 0 && (
        <section id="team" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8">
          <div className="text-center"><p className="eyebrow">The hands behind the magic</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Meet our team</h2></div>
          <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {stylists.slice(0, 4).map((person) => <li key={person.id} className="text-center"><Photo src={person.photo} alt={person.name} sizes="(min-width:1024px) 22vw, 45vw" className="mx-auto aspect-square w-full max-w-[220px] rounded-full border border-line" /><h3 className="mt-4 text-2xl font-semibold">{person.name}</h3>{person.bio && <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{person.bio}</p>}</li>)}
          </ul>
        </section>
      )}

      {photos.length > 1 && (
        <section id="gallery" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-8 flex items-end justify-between gap-4"><div><p className="eyebrow">A glimpse inside</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Our Gallery</h2></div><Link href="/gallery" className="text-sm font-medium text-brand underline decoration-gold underline-offset-4">View gallery</Link></div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.slice(0, 4).map((p) => <li key={p.id}><Link href="/gallery" aria-label={`View gallery photo: ${p.alt}`} className="group block overflow-hidden rounded-2xl border border-line"><Photo src={p.url} alt={p.alt} sizes="(min-width:640px) 25vw, 50vw" className="aspect-square transition duration-500 group-hover:scale-[1.03]" /></Link></li>)}
          </ul>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[2rem] bg-brand px-6 py-9 text-brand-fg shadow-lifted sm:px-10 lg:px-14">
          <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border border-white/15" aria-hidden />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full border border-white/10" aria-hidden />
          <div className="relative flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-gold"><Sparkles size={27} /></span><div><p className="font-display text-2xl font-semibold sm:text-3xl">Your next great look starts here.</p><p className="mt-1 text-sm text-white/75">Choose your service and book your moment at Lilland Salon.</p></div></div>
            <Link href={BOOK_HREF} className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-[rgb(var(--gold))] px-6 text-sm font-semibold text-[#1b2c22] transition hover:brightness-105">Book now <ArrowRight size={17} /></Link>
          </div>
        </div>
      </section>

      {hasVisit && (
        <section id="visit" className="scroll-mt-24 border-t border-line bg-card/50 py-14">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-2 lg:px-8">
            <div><p className="eyebrow">We would love to see you</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Visit Lilland</h2><p className="mt-3 max-w-md text-muted">Plan your visit or get in touch with our team.</p><Link href={BOOK_HREF} className="btn mt-6">Book your appointment</Link></div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {s.address && <li className="flex gap-3 rounded-2xl border border-line bg-card p-4"><MapPin size={20} className="mt-1 shrink-0 text-gold" /><div><p className="font-semibold">Address</p><a className="mt-1 block text-sm text-muted hover:text-brand" href={mapsLink(s.address)} target="_blank" rel="noopener noreferrer">{s.address}</a></div></li>}
              {s.openingHours && <li className="flex gap-3 rounded-2xl border border-line bg-card p-4"><Clock size={20} className="mt-1 shrink-0 text-gold" /><div><p className="font-semibold">Opening hours</p><p className="mt-1 text-sm text-muted">{s.openingHours}</p></div></li>}
              {s.phone && <li className="flex gap-3 rounded-2xl border border-line bg-card p-4"><Phone size={20} className="mt-1 shrink-0 text-gold" /><div><p className="font-semibold">Call us</p><a className="mt-1 block text-sm text-muted hover:text-brand" href={telLink(s.phone)}>{s.phone}</a></div></li>}
              <li className="flex gap-3 rounded-2xl border border-line bg-card p-4"><Tag size={20} className="mt-1 shrink-0 text-gold" /><div><p className="font-semibold">Clear service prices</p><p className="mt-1 text-sm text-muted">See the price and duration before you book.</p></div></li>
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
