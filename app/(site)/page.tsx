import Link from 'next/link';
import type { Metadata } from 'next';
import { Clock, MapPin, Phone, CalendarCheck, ShieldCheck, Undo2, Tag } from 'lucide-react';
import { BOOK_HREF, getPublicSite, mapsLink, telLink } from '@/lib/site';
import { duration, kes } from '@/lib/salon/format';
import { Photo } from '@/components/site/photo';
import { Logo } from '@/components/ui/logo';
import { siteUrl } from '@/lib/site-url';

export const revalidate = 300;
export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function Home() {
  const { settings: s, services, stylists, photos } = await getPublicSite(6);
  const hero = photos[0] ?? null;
  const hasVisit = !!(s.address || s.phone || s.openingHours);

  const why = [
    { icon: CalendarCheck, t: 'Book any time', d: 'See real availability and reserve your slot online, day or night.' },
    { icon: ShieldCheck, t: 'No double bookings', d: 'A time is held for you the moment you book. Nobody else can take it.' },
    ...(s.cancelHours > 0 ? [{ icon: Undo2, t: 'Flexible changes', d: `Plans change. Cancel online up to ${s.cancelHours} ${s.cancelHours === 1 ? 'hour' : 'hours'} before your appointment.` }] : []),
    { icon: Tag, t: 'Clear prices', d: 'Every service shows its duration and price before you book.' }
  ];

  const ld = {
    '@context': 'https://schema.org', '@type': 'BeautySalon', name: s.salonName, url: siteUrl(),
    ...(s.phone && { telephone: s.phone }), ...(s.address && { address: s.address }), ...(s.openingHours && { openingHours: s.openingHours }),
    ...(hero && { image: hero.url })
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 md:grid-cols-[1.1fr_0.9fr] md:pt-20">
        <div className="animate-rise">
          <p className="eyebrow">Hair, beauty and wellness</p>
          <h1 className="mt-4 text-5xl font-semibold leading-[1.05] sm:text-6xl lg:text-7xl">Time to feel <em className="font-medium text-brand">your best.</em></h1>
          <p className="mt-6 max-w-md text-lg text-muted">Choose your service and your stylist, pick a time, and you are booked. It takes about a minute.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={BOOK_HREF} className="btn">Book an appointment</Link>
            <Link href="/services" className="btn-ghost">See services and prices</Link>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-sm md:max-w-none">
          {hero ? (
            <Photo src={hero.url} alt={hero.alt} sizes="(min-width:768px) 40vw, 90vw" priority className="group aspect-[4/5] rounded-t-[999px] rounded-b-3xl border border-line shadow-soft" />
          ) : (
            <div aria-hidden className="flex aspect-[4/5] items-center justify-center rounded-t-[999px] rounded-b-3xl border border-line bg-champagne"><div className="scale-[2.4]"><Logo compact /></div></div>
          )}
          <span aria-hidden className="absolute -bottom-3 -left-3 -z-10 h-24 w-24 rounded-full border border-gold/50" />
        </div>
      </section>

      {/* Services */}
      {services.length > 0 && (
        <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div><p className="eyebrow">What we do</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Services</h2></div>
            <Link href="/services" className="link text-sm">View all</Link>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.slice(0, 6).map((v) => (
              <li key={v.id} className="card card-hover group flex flex-col !p-0 overflow-hidden">
                {v.image && <Photo src={v.image} alt={v.name} sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" className="aspect-[16/10]" />}
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-2xl font-semibold">{v.name}</h3>
                  {v.description && <p className="mt-2 text-sm text-muted">{v.description}</p>}
                  <p className="mt-auto flex items-center justify-between pt-5 text-sm"><span className="text-muted">{duration(v.durationMin)}</span><span className="font-medium text-brand">{kes(v.price)}</span></p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Team */}
      {stylists.length > 0 && (
        <section id="team" className="scroll-mt-20 bg-champagne/40 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p className="eyebrow">The people</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Meet your stylists</h2>
            <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {stylists.map((p) => (
                <li key={p.id} className="group text-center">
                  <Photo src={p.photo} alt={p.name} sizes="(min-width:1024px) 22vw, 45vw" className="mx-auto aspect-square w-full max-w-[220px] rounded-full border border-line" />
                  <h3 className="mt-4 text-2xl font-semibold">{p.name}</h3>
                  {p.bio && <p className="mx-auto mt-1 max-w-[16rem] text-sm text-muted">{p.bio}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Gallery preview */}
      {photos.length > 1 && (
        <section id="gallery" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div><p className="eyebrow">Our work</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Gallery</h2></div>
            <Link href="/gallery" className="link text-sm">See all photos</Link>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.slice(0, 6).map((p) => (
              <li key={p.id}><Link href="/gallery" aria-label={`Open gallery: ${p.alt}`} className="group block"><Photo src={p.url} alt={p.alt} sizes="(min-width:640px) 33vw, 50vw" className="aspect-square rounded-2xl" /></Link></li>
            ))}
          </ul>
        </section>
      )}

      {/* Why us (only statements the system really guarantees) */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p className="eyebrow">Why book with us</p><h2 className="mt-2 text-4xl font-semibold sm:text-5xl">Easy from start to finish</h2>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {why.map(({ icon: I, t, d }) => (
            <li key={t} className="card"><span aria-hidden className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-champagne text-brand"><I size={20} /></span><h3 className="text-xl font-semibold">{t}</h3><p className="mt-1.5 text-sm text-muted">{d}</p></li>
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
    </>
  );
}
