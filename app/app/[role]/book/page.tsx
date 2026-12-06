import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { BookingWizard } from '@/components/booking-wizard';
import { getSettings } from '@/lib/settings';
import { PageHeader } from '@/components/ui/page-header';

export default async function BookPage() {
  const s = await requireRole(['customer']);
  const [{ cancelHours, salonName, address }, { data: p }] = await Promise.all([
    getSettings(s.salonId), admin().from('profiles').select('phone').eq('id', s.userId).maybeSingle()
  ]);
  return (
    <>
      <PageHeader title="Book an appointment" description="Four quick steps. You can go back at any time." />
      <BookingWizard cancelHours={cancelHours} salonName={salonName} address={address} me={{ name: s.fullName ?? '', email: s.email ?? '', phone: p?.phone ?? '' }} />
    </>
  );
}
