import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { BranchManager } from '@/components/branch-manager';

export const dynamic = 'force-dynamic';

export default async function Branches() {
  const session = await requireRole(['admin']);
  const { data, error } = await admin().from('salon_branches')
    .select('id,name,code,address,phone,timezone,active,is_primary,created_at')
    .eq('salon_id', session.salonId).order('is_primary', { ascending: false }).order('name');
  if (error) {
    console.error('[admin-branches] could not load branches:', error.message);
    return <><PageHeader title="Branches" description="Manage your salon locations." /><p role="alert" className="card text-sm text-danger">Branches could not be loaded. Please refresh or contact support.</p></>;
  }
  return (
    <>
      <PageHeader title="Branches" description="Create and manage salon locations. Changes apply only to this salon." />
      <BranchManager branches={data ?? []} />
    </>
  );
}
