import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CustomerFamilyManager } from '@/components/customer-family-manager';

export const dynamic = 'force-dynamic';

export default async function FamilyPage() {
  const session = await requireRole(['customer']);
  const { data, error } = await admin().from('customer_family_members')
    .select('id,display_name,date_of_birth,relationship,guardian_consent_at')
    .eq('salon_id', session.salonId).eq('guardian_user_id', session.userId)
    .eq('active', true).order('created_at', { ascending: true });
  if (error) {
    console.error('[customer-family] load failed:', error.message);
    return <><PageHeader title="Family profiles" description="Manage the people you book salon services for." /><p role="alert" className="card text-sm text-danger">Family profiles could not be loaded. Refresh or contact support.</p></>;
  }
  return <>
    <PageHeader title="Family profiles" description="Save children and dependants once, then use their details when making appointments." />
    <CustomerFamilyManager initialMembers={data ?? []} />
  </>;
}
