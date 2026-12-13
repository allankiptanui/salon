import type { Metadata } from 'next';
import Image from 'next/image';
import { CalendarDays, ShieldCheck, Sparkles } from 'lucide-react';
import { GuestBookingWizard } from '@/components/guest-booking-wizard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Book an appointment', description: 'Book your Lilland Salon appointment online.' };

export default function PublicBookingPage(){
  return (
    <div className="mx-auto max-w-7xl px-4 pb-14 pt-7 sm:px-6 lg:px-8">
      <section className="relative isolate mb-8 min-h-[18rem] overflow-hidden rounded-[2rem] bg-brand shadow-lifted sm:min-h-[21rem]">
        <Image src="/images/lilland-booking-hero.webp" alt="Lilland Salon stylist creating a beautiful natural hairstyle" fill priority sizes="(min-width: 1280px) 1200px, 100vw" className="object-cover object-[58%_42%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#102b21]/95 via-[#153a2b]/75 to-[#153a2b]/15" />
        <div className="relative flex min-h-[18rem] items-center px-6 py-10 sm:min-h-[21rem] sm:px-10 lg:px-14">
          <div className="max-w-2xl text-white">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-medium uppercase tracking-[0.18em] text-white/90 backdrop-blur"><Sparkles size={14} className="text-gold" aria-hidden/> Your Lilland moment</p>
            <h1 className="mt-5 font-display text-4xl font-semibold leading-tight sm:text-5xl lg:text-6xl">Book your appointment.</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-white/85 sm:text-base">Choose your service, stylist and time. After your booking is saved, create your customer account and verify your email to claim it.</p>
            <div className="mt-6 flex flex-wrap gap-4 text-xs font-medium text-white/90 sm:text-sm">
              <span className="inline-flex items-center gap-2"><CalendarDays size={16} className="text-gold" aria-hidden/> Live appointment availability</span>
              <span className="inline-flex items-center gap-2"><ShieldCheck size={16} className="text-gold" aria-hidden/> Secure account verification</span>
            </div>
          </div>
        </div>
      </section>
      <GuestBookingWizard />
    </div>
  );
}
