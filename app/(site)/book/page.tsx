import type { Metadata } from 'next';
import { GuestBookingWizard } from '@/components/guest-booking-wizard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Book an appointment', description: 'Book your Lilland Salon appointment online.' };

export default function PublicBookingPage(){
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <header className="mb-8 text-center">
        <p className="eyebrow">Lilland Salon</p>
        <h1 className="mt-2 font-display text-4xl font-semibold sm:text-5xl">Book your appointment</h1>
        <p className="mt-3 text-sm text-muted">Choose a service, stylist and time. Create your account after your booking is saved.</p>
      </header>
      <GuestBookingWizard />
    </div>
  );
}
