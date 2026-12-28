import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { getSettings } from '@/lib/settings';
import { PageHeader } from '@/components/ui/page-header';
import { WalkInBookingForm } from '@/components/walk-in-booking-form';

export const dynamic = 'force-dynamic';

export default async function WalkInsPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['receptionist','manager','admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : s.branchId;
  const db = admin();
  const [{data:branches,error:branchError},{data:branch,error:selectedBranchError}] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name'),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('id',branchId).eq('active',true).maybeSingle()
  ]);
  if(branchError||selectedBranchError||!branch){
    console.error('[walk-ins] branch query failed:',branchError?.message,selectedBranchError?.message);
    return <><PageHeader title="Walk-in bookings"/><p role="alert" className="card text-sm text-danger">Could not load the selected branch.</p></>;
  }
  const [{data:services,error:serviceError},{data:staffRows,error:staffError},{data:memberships,error:membershipError}] = await Promise.all([
    db.from('salon_services').select('id,name,duration_min,price').eq('salon_id',s.salonId).or(`branch_id.is.null,branch_id.eq.${branchId}`).eq('active',true).is('deleted_at',null).order('name'),
    db.from('staff_profiles').select('user_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('branch_id',branchId).eq('active',true),
    db.from('salon_memberships').select('user_id').eq('salon_id',s.salonId).eq('role','staff').eq('active',true)
  ]);
  const activeStaffIds=new Set((memberships??[]).map((x:any)=>x.user_id));
  const staff=(staffRows??[]).filter((x:any)=>activeStaffIds.has(x.user_id));
  const staffIds=staff.map((x:any)=>x.user_id);
  const {data:links,error:linksError}=staffIds.length
    ? await db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId).in('staff_id',staffIds)
    : {data:[] as any[],error:null};
  if(serviceError||staffError||membershipError||linksError){
    console.error('[walk-ins] service/staff query failed:',serviceError?.message,staffError?.message,membershipError?.message,linksError?.message);
    return <><PageHeader title="Walk-in bookings"/><p role="alert" className="card text-sm text-danger">Could not load services and stylists for this branch.</p></>;
  }
  const settings=await getSettings(s.salonId);
  const stylists=(staff??[]).map((row:any)=>({
    id:row.user_id,
    name:row.profiles?.full_name??'Stylist',
    serviceIds:(links??[]).filter((link:any)=>link.staff_id===row.user_id).map((link:any)=>link.service_id)
  }));
  return <>
    <PageHeader title="Walk-in bookings" description="Create an appointment at reception. The same deposit amount, payment hold and cash receipt rules apply as online bookings."/>
    {(branches??[]).length>1&&<form method="get" className="mb-5 flex flex-wrap items-end gap-2">
      <label className="text-sm">Branch<select className="field mt-1" name="branch" defaultValue={branchId}>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <button className="btn-ghost">Switch branch</button>
    </form>}
    <WalkInBookingForm role={s.role} branchId={branchId} branchName={branch.name} services={services??[]} stylists={stylists}
      depositPercent={settings.depositPercent} holdMinutes={settings.paymentHoldMinutes}/>
  </>;
}
