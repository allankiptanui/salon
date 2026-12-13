import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { ArrowRight, CalendarDays, Heart, ShieldCheck, Sparkles } from 'lucide-react';
import { BOOK_HREF, getPublicSite } from '@/lib/site';

export const metadata: Metadata = {
  title: 'About Lilland Salon',
  description: 'Discover the Lilland Salon approach to hair, beauty and grooming.',
  alternates: { canonical: '/about' }
};

export default async function AboutPage() {
  const { settings, services, branches } = await getPublicSite(8);
  return (
    <div className="bg-[#fbf7ee]">
      <section className="relative isolate overflow-hidden bg-[#103b25]">
        <Image src="/images/lilland-salon-hero.webp" alt="A client enjoying a beauty service in a warm, emerald-accented salon" fill priority sizes="100vw" className="object-cover object-[68%_40%]"/>
        <div className="absolute inset-0 bg-gradient-to-r from-[#092b19]/95 via-[#092b19]/80 to-[#092b19]/15"/>
        <div className="relative mx-auto flex min-h-[18rem] max-w-7xl items-center px-5 py-12 sm:min-h-[21rem] sm:px-8 lg:px-10">
          <div className="max-w-2xl text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-[#e6bf67]">The Lilland experience</p>
            <h1 className="mt-3 font-display text-4xl font-semibold leading-tight sm:text-5xl">Look Beautiful.<br/>Feel Confident.</h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-white/85">A considered destination for hair, beauty and grooming, with a focus on thoughtful service and helping you feel confident in your own look.</p>
            <Link href={BOOK_HREF} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#d9aa43] px-5 text-sm font-bold text-[#173722]">Explore an appointment <ArrowRight size={16}/></Link>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[1.1fr_.9fr] lg:items-center lg:py-16">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#ad791b]">About {settings.salonName}</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-[#123b26] sm:text-4xl">Beauty and grooming, centred on you.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-[#626459]">Lilland Salon brings hair, beauty and grooming services together in one place. The service menu is designed to make it easier to understand what is available, compare the listed prices and choose the service that suits your visit.</p>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-[#626459]">For online appointments, select a branch, service and stylist, then choose from the available times shown in the booking journey. The price shown is based on the configured service and applicable price category. Any additional work should be explained and agreed before it is provided.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/services" className="inline-flex min-h-10 items-center rounded-full border border-[#99752f] px-5 text-xs font-semibold text-[#183923]">View services</Link>
            <Link href="/contact" className="inline-flex min-h-10 items-center rounded-full bg-[#07502a] px-5 text-xs font-semibold text-white">Branch information</Link>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { icon: Sparkles, title: 'A considered menu', text: 'Explore the services currently listed by the salon.' },
            { icon: ShieldCheck, title: 'Clear booking steps', text: 'Review your selected service, stylist, date and time before submitting.' },
            { icon: Heart, title: 'Your appointment', text: 'Choose the branch and time that work for your visit.' }
          ].map(({icon:Icon,title,text}) => <div key={title} className="rounded-2xl border border-[#e7decd] bg-[#fffdf8] p-5 shadow-sm"><span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d9b763] text-[#b4811e]"><Icon size={19}/></span><h3 className="mt-3 font-display text-lg font-semibold text-[#183923]">{title}</h3><p className="mt-1 text-xs leading-5 text-[#777568]">{text}</p></div>)}
        </div>
      </section>

      <section className="border-y border-[#e8dfcd] bg-[#fffdf8]">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#ad791b]">What you can explore</p><h2 className="mt-1 font-display text-3xl font-semibold text-[#123b26]">Our services</h2></div><Link href="/services" className="text-xs font-semibold text-[#07502a] underline decoration-[#c99b34] underline-offset-4">Full service menu <ArrowRight size={13} className="inline"/></Link></div>
          {services.length ? <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{services.slice(0,4).map((service)=><li key={service.id} className="rounded-xl border border-[#e8dfce] bg-[#fbf7ee] p-4"><h3 className="font-display text-base font-semibold text-[#183923]">{service.name}</h3>{service.description&&<p className="mt-1 text-xs leading-5 text-[#777568]">{service.description}</p>}</li>)}</ul> : <p className="mt-5 text-sm text-[#777568]">The service menu is being updated. Please check again later.</p>}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[#064522] p-6 text-white sm:flex-row sm:items-center sm:px-8"><div><h2 className="font-display text-2xl font-semibold">Ready to plan your visit?</h2><p className="mt-1 text-xs text-white/75">Choose your branch, service and preferred appointment time.</p></div><Link href={BOOK_HREF} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#d9aa43] px-5 text-xs font-bold text-[#173722]">Book now <CalendarDays size={15}/></Link></div>
      </section>
    </div>
  );
}
