import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CustomerWaitlist } from '@/components/customer-waitlist';

export const dynamic='force-dynamic';
export default async function CustomerWaitlistPage(){
 const s=await requireRole(['customer']);const db=admin();
 const [{data:branches},{data:services},{data:staff},{data:links}]=await Promise.all([
  db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name'),
  db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name'),
  db.from('staff_profiles').select('user_id,branch_id,profiles(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',s.branchIds),
  db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId)
 ]);
 return <><PageHeader title="Waitlist and last-minute openings" description="Join a branch/service queue and receive an in-app notification when a suitable opening is offered."/><CustomerWaitlist branches={branches??[]} services={services??[]} stylists={(staff??[]).map((x:any)=>({id:x.user_id,branch_id:x.branch_id,name:x.profiles?.full_name??'Stylist'}))} links={links??[]}/></>;
}
