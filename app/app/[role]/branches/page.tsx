import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { BranchManager } from '@/components/branch-manager';
import { BranchAssignments } from '@/components/branch-assignments';
import { BranchCheckinQrManager } from '@/components/branch-checkin-qr-manager';

export const dynamic = 'force-dynamic';

export default async function Branches() {
  const session = await requireRole(['admin']);
  const db = admin();
  const [{ data: branches, error }, { data: members, error: memberError }, { data: assignments, error: assignmentError }] = await Promise.all([
    db.from('salon_branches').select('id,name,code,address,phone,timezone,active,is_primary,created_at')
      .eq('salon_id', session.salonId).order('is_primary', { ascending: false }).order('name'),
    db.from('salon_memberships').select('user_id,role,profiles!salon_memberships_user_id_fkey(full_name,email)')
      .eq('salon_id',session.salonId).in('role',['manager','receptionist','staff']).eq('active',true),
    db.from('salon_branch_assignments').select('id,user_id,branch_id,active')
      .eq('salon_id',session.salonId).eq('active',true)
  ]);
  if (error || memberError || assignmentError) {
    console.error('[admin-branches] load failed:',error?.message,memberError?.message,assignmentError?.message);
    return <><PageHeader title="Branches" description="Manage your salon locations." /><p role="alert" className="card text-sm text-danger">Branch management could not be loaded. Please refresh or contact support.</p></>;
  }
  return <>
    <PageHeader title="Branches" description="Create and manage salon locations. Changes apply only to this salon." />
    <div className="space-y-6"><BranchManager branches={branches ?? []} authority={session.authority === 'owner' ? 'owner' : 'admin'}/><BranchCheckinQrManager branches={branches ?? []}/>
      <BranchAssignments members={(members ?? []) as any[]} branches={(branches ?? []).filter(b=>b.active)} assignments={assignments ?? []}/>
    </div>
  </>;
}
