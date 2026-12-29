import type { Metadata } from 'next';
import Image from 'next/image';
import { ShieldCheck } from 'lucide-react';
import { notFound } from 'next/navigation';
import { GuestBookingWizard } from '@/components/guest-booking-wizard';
import { isPublicSalonSlug } from '@/lib/salon/public-booking';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Book an appointment',
  description: 'Choose your service, stylist and preferred appointment time at Lilland Salon.'
};

export default async function PublicBookingPage({ searchParams }: { searchParams: Promise<{ salon?: string }> }) {
  const params = await searchParams;
  const salonSlug = params.salon;
  if (salonSlug !== undefined && !isPublicSalonSlug(salonSlug)) notFound();
  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 pt-3 sm:px-6 lg:px-9">
      <section className="relative isolate mb-5 min-h-[9.5rem] overflow-hidden rounded-b-[1.4rem] bg-[#083e21] shadow-sm sm:min-h-[10.5rem] sm:rounded-2xl">
        <Image src="/images/lilland-booking-hero.webp" alt="Enjoy a luxurious beauty experience at Lilland Salon" fill priority sizes="(min-width: 1280px) 1200px, 100vw" className="object-cover object-[75%_35%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#052d18]/95 via-[#07391f]/85 to-[#07391f]/15" aria-hidden="true" />
        <div className="relative flex min-h-[9.5rem] items-center px-6 py-5 sm:min-h-[10.5rem] sm:px-10">
          <div className="max-w-xl text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-[#e5bd64]">Your Lilland moment</p>
            <h1 className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">Book Your Appointment</h1>
            <p className="mt-1 max-w-lg text-xs leading-5 text-white/85 sm:text-sm">Choose a service, stylist and time. Create your account after your booking is saved.</p>
          </div>
        </div>
      </section>
      <GuestBookingWizard salonSlug={salonSlug} />
      <p className="mt-4 flex items-center justify-center gap-2 text-center text-[11px] text-muted"><ShieldCheck size={14} className="text-[#bd891d]"/> Your information is private and only used for your booking.</p>
    </div>
  );
}
