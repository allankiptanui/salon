import Link from 'next/link';
import type { Metadata } from 'next';
import { Clock, MapPin, Phone, CalendarCheck, ShieldCheck, Undo2, Tag, ArrowDown } from 'lucide-react';
import { BOOK_HREF, getPublicSite, mapsLink, telLink } from '@/lib/site';
import { Marquee, Reveal, Spotlight } from '@/components/home/motion';
import { ServicePicker } from '@/components/home/service-picker';
import { BeforeAfter, type Pair } from '@/components/home/before-after';
import { Gallery, Stylists } from '@/components/home/showcase';
import { HeroPhoto } from '@/components/home/hero-photo';
import { QuickBook } from '@/components/home/quick-book';
import { MobileDock } from '@/components/home/dock';
import { kes } from '@/lib/salon/format';
import { siteUrl } from '@/lib/site-url';
import { samplePhotos } from '@/lib/home-photos';

export const revalidate = 300;
export const metadata: Metadata = { alternates: { canonical: '/salon' } };

export default async function Home() {
  const { settings: s, services, stylists, photos } = await getPublicSite(24);
  const hero = photos[0] ?? null;
  // The salon's own uploads always win. Sample pictures only fill the gaps, and the page never draws stand-ins.
  const sample = samplePhotos();
  const heroSrc = hero?.url ?? sample.hero;
  const heroAlt = hero?.alt ?? 'Lilland Salon';
  const hasVisit = !!(s.address || s.phone || s.openingHours);

  // Gallery captions "Before: Silk press" and "After: Silk press" make a comparison pair.
  const tagged = new Map<string, Partial<Pair>>();
  for (const p of photos) {
    const m = p.caption?.match(/^\s*(before|after)\s*:\s*(.+)$/i);
    if (!m) continue;
    const name = m[2].trim();
    tagged.set(name, { ...tagged.get(name), name, [m[1].toLowerCase()]: p.url });
  }
  const real = [...tagged.values()].filter((p): p is Pair => !!(p.before && p.after));
  const pairs = real.length ? real : sample.pair ? [sample.pair] : [];
  const galleryPhotos = photos.length > 1 ? photos : sample.gallery;

  const why = [
    { icon: CalendarCheck, t: 'Book any time', d: 'See real availability and reserve your slot online, day or night.' },
    { icon: ShieldCheck, t: 'No double bookings', d: 'A time is held for you the moment you book. Nobody else can take it.' },
    ...(s.cancelHours > 0 ? [{ icon: Undo2, t: 'Flexible changes', d: `Plans change. Cancel online up to ${s.cancelHours} ${s.cancelHours === 1 ? 'hour' : 'hours'} before your appointment.` }] : []),
    { icon: Tag, t: 'Clear prices', d: 'Every service shows its duration and price before you book.' }
  ];

  const ld = {
    '@context': 'https://schema.org', '@type': 'BeautySalon', name: s.salonName, url: `${siteUrl()}/salon`,
    ...(s.phone && { telephone: s.phone }), ...(s.address && { address: s.address }), ...(s.openingHours && { openingHours: s.openingHours }),
    ...(hero && { image: hero.url })
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />

      <div aria-hidden className="scroll-bar" />
      {/* Hero */}
      <Spotlight>
        <div className={`mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 md:pt-20 ${heroSrc ? 'md:grid-cols-[1.1fr_0.9fr]' : ''}`}>
          <div>
            <p className="eyebrow animate-rise">Hair, beauty and wellness</p>
            <h1 className="mt-4 text-5xl font-semibold leading-[1.05] sm:text-6xl lg:text-7xl">
              {['Time', 'to', 'feel', 'your', 'best.'].map((w, i) => <span key={w}><span className={`word ${i > 2 ? 'italic text-brand' : ''}`} style={{ animationDelay: `${i * 110}ms` }}>{w}</span>{' '}</span>)}
            </h1>
            <p className="mt-6 max-w-md text-lg text-muted">Choose your service and your stylist, pick a time, and you are booked.</p>
            {services.length > 0 ? <QuickBook services={services} /> : <Link href={BOOK_HREF} className="btn mt-8 min-h-14 px-8 text-base">Book an appointment</Link>}
            {services.length > 0 && <a href="#services" className="link mt-5 inline-flex items-center gap-1.5 text-sm">Compare services <ArrowDown size={14} aria-hidden /></a>}
          </div>
          {heroSrc && <HeroPhoto src={heroSrc} alt={heroAlt} chips={services.slice(0, 2).map((v) => ({ name: v.name, price: kes(v.price) }))} />}
        </div>
      </Spotlight>

      {services.length > 0 && <Marquee items={services.map((v) => v.name)} />}

      {services.length > 0 && (
        <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <Reveal>
            <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <div><p className="eyebrow">What we do</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Pick your service</h2></div>
              <Link href="/services" className="link text-sm">View all</Link>
            </div>
            <ServicePicker services={services} />
          </Reveal>
        </section>
      )}

      <section aria-labelledby="how" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p className="eyebrow">How it works</p><h2 id="how" className="mt-2 text-4xl font-semibold sm:text-5xl">Booked in three steps</h2>
        <ol className="relative mt-10 grid gap-8 md:grid-cols-3">
          <span aria-hidden className="draw-line absolute left-0 right-0 top-6 hidden h-px bg-brand md:block" />
          {[['Choose', 'Pick your service and stylist.'], ['Pick a time', 'See the slots that are free.'], ['Confirm', 'Check the price and confirm your booking.']].map(([t, d], i) => (
            <li key={t} className="step relative"><span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-ink font-display text-xl text-ink-fg">{i + 1}</span><h3 className="mt-4 text-2xl font-semibold">{t}</h3><p className="mt-1 text-sm text-muted">{d}</p></li>
          ))}
        </ol>
      </section>

      {pairs.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <Reveal>
            <div className="mb-10 text-center"><p className="eyebrow">Transformations</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Before and after</h2></div>
            <BeforeAfter pairs={pairs} />
          </Reveal>
        </section>
      )}

      {stylists.length > 0 && (
        <section id="team" className="scroll-mt-20 bg-champagne/40 py-16">
          <Reveal className="mx-auto max-w-6xl px-4 sm:px-6">
            <p className="eyebrow">The people</p><h2 className="mb-10 mt-2 text-4xl font-semibold sm:text-5xl">Meet your stylists</h2>
            <Stylists stylists={stylists} />
          </Reveal>
        </section>
      )}

      {galleryPhotos.length > 1 && (
        <section id="gallery" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <Reveal>
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div><p className="eyebrow">Our work</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Gallery</h2></div>
              {photos.length > 1 && <Link href="/gallery" className="link text-sm">See all photos</Link>}
            </div>
            <Gallery photos={galleryPhotos.slice(0, 12)} />
          </Reveal>
        </section>
      )}

      {/* Why us (only statements the system really guarantees) */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p className="eyebrow">Why book with us</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Easy from start to finish</h2>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {why.map(({ icon: I, t, d }) => (
            <li key={t} className="card card-hover"><span aria-hidden className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-champagne text-brand"><I size={20} /></span><h3 className="text-xl font-semibold">{t}</h3><p className="mt-1.5 text-sm text-muted">{d}</p></li>
          ))}
        </ul>
      </section>

      {/* Visit */}
      {hasVisit && (
        <section id="visit" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-8 sm:px-6">
          <div className="card grid gap-8 !p-8 md:grid-cols-2">
            <div><p className="eyebrow">Visit us</p><h2 className="mt-2 text-4xl font-semibold">Find the salon</h2>
              <Link href={BOOK_HREF} className="btn mt-6">Book your visit</Link></div>
            <ul className="space-y-5 text-sm">
              {s.address && <li className="flex gap-3"><MapPin size={20} aria-hidden className="mt-0.5 shrink-0 text-brand" /><div><p className="font-medium">Address</p><a className="text-muted hover:text-brand" href={mapsLink(s.address)} target="_blank" rel="noopener noreferrer">{s.address} <span className="sr-only">(opens map in a new tab)</span></a></div></li>}
              {s.openingHours && <li className="flex gap-3"><Clock size={20} aria-hidden className="mt-0.5 shrink-0 text-brand" /><div><p className="font-medium">Opening hours</p><p className="text-muted">{s.openingHours}</p></div></li>}
              {s.phone && <li className="flex gap-3"><Phone size={20} aria-hidden className="mt-0.5 shrink-0 text-brand" /><div><p className="font-medium">Phone</p><a className="text-muted hover:text-brand" href={telLink(s.phone)}>{s.phone}</a></div></li>}
            </ul>
          </div>
        </section>
      )}
      <MobileDock tel={s.phone ? telLink(s.phone) : null} />
    </>
  );
}
