import { requireRole } from '@/lib/session';
import { BookingWizard } from '@/components/booking-wizard';

export default async function BookPage() {
  await requireRole(['customer']);
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Book an appointment</h1>
      <BookingWizard />
    </>
  );
}
