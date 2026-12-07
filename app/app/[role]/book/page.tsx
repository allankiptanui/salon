import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { BookingWizard } from '@/components/booking-wizard';
import { getSettings } from '@/lib/settings';
import { PageHeader } from '@/components/ui/page-header';

export default async function BookPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const [{ branch: requestedBranch }, s] = await Promise.all([searchParams, requireRole(['customer'])]);
  const [{ cancelHours, salonName, address, depositPercent, paymentHoldMinutes }, { data: p }, { data: branches, error: branchError }] = await Promise.all([
    getSettings(s.salonId),
    admin().from('profiles').select('phone').eq('id', s.userId).maybeSingle(),
    admin().from('salon_branches').select('id,name,address').eq('salon_id', s.salonId).eq('active', true).order('is_primary', { ascending: false }).order('name')
  ]);
  if (branchError) console.error('[booking-page] branch lookup failed:', branchError.message);
  const initialBranchId = (branches ?? []).some((branch) => branch.id === requestedBranch) ? requestedBranch! : '';
  return (
    <>
      <PageHeader title="Book an appointment" description="Four quick steps. You can go back at any time." />
      <BookingWizard branches={(branches ?? []) as { id: string; name: string; address: string | null }[]} initialBranchId={initialBranchId} cancelHours={cancelHours} depositPercent={depositPercent} paymentHoldMinutes={paymentHoldMinutes} salonName={salonName} address={address} me={{ name: s.fullName ?? '', email: s.email ?? '', phone: p?.phone ?? '' }} />
    </>
  );
}
