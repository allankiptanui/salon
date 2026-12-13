import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { BranchCheckinQrManager } from '@/components/branch-checkin-qr-manager';

export const dynamic = 'force-dynamic';

export default async function CheckinQrPage() {
  const s=await requireRole(['manager','admin']);
  const {data:branches,error}=await admin().from('salon_branches')
    .select('id,name,code,active').eq('salon_id',s.salonId).in('id',s.branchIds).order('name');
  if(error) {
    console.error('[checkin-qr-page] branch lookup failed:',error.message);
    return <><PageHeader title="Entrance QR codes"/><p role="alert" className="card text-sm text-danger">Branch QR management could not be loaded.</p></>;
  }
  return <>
    <PageHeader title="Entrance QR codes" description="Retrieve, copy and rotate permanent branch check-in links. Rotation invalidates old printed codes."/>
    <BranchCheckinQrManager branches={branches??[]}/>
  </>;
}
