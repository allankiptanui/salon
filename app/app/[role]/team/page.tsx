import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { StaffEditor } from '@/components/staff-editor';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Team() {
  const s = await requireRole(['manager', 'admin']);
  const db = admin();
  const serviceScope = 'branch_id.is.null,branch_id.in.(' + s.branchIds.join(',') + ')';
  const [{ data: staff, error: staffError }, { data: services, error: servicesError }, { data: hours, error: hoursError }] = await Promise.all([
    db.from('staff_profiles').select('user_id,active,bio,photo_path,branch_id,profiles(full_name,email)')
      .eq('salon_id', s.salonId).in('branch_id', s.branchIds),
    db.from('salon_services').select('id,name').eq('salon_id', s.salonId).is('deleted_at', null)
      .or(serviceScope).order('name'),
    db.from('staff_hours').select('staff_id,weekday,start_time,end_time,branch_id')
      .eq('salon_id', s.salonId).in('branch_id', s.branchIds)
  ]);
  if (staffError || servicesError || hoursError) {
    console.error('[team] branch-scoped query failed:',staffError?.message,servicesError?.message,hoursError?.message);
    return <><PageHeader title="Team" /><p role="alert" className="card text-sm text-danger">Team data could not be loaded for your assigned branches.</p></>;
  }
  const staffIds = (staff ?? []).map((st:any)=>st.user_id);
  const [{ data: staffMemberships, error: membershipError }, { data: links, error: linksError }] = await Promise.all([
    staffIds.length ? db.from('salon_memberships').select('user_id')
      .eq('salon_id',s.salonId).eq('role','staff').eq('active',true).in('user_id',staffIds)
      : Promise.resolve({data:[],error:null}),
    staffIds.length ? db.from('staff_services').select('staff_id,service_id')
      .eq('salon_id',s.salonId).in('staff_id',staffIds)
      : Promise.resolve({data:[],error:null})
  ]);
  if (membershipError || linksError) {
    console.error('[team] membership/link query failed:',membershipError?.message,linksError?.message);
    return <><PageHeader title="Team" /><p role="alert" className="card text-sm text-danger">Team assignments could not be loaded.</p></>;
  }

  // Active salon membership is the source of truth for who belongs on Team.
  const activeStaffIds = new Set((staffMemberships ?? []).map((m: any) => m.user_id));
  const teamMembers = (staff ?? []).filter((st: any) => activeStaffIds.has(st.user_id));

  return (
    <>
      <PageHeader title="Team" description="Manage the stylists assigned to your authorized branches. Service and hour changes remain subject to branch-level permissions." />
      {!teamMembers.length ? <p className="card text-sm text-muted">No stylists are assigned to your branches.</p> : (
        <div className="space-y-4">
          {teamMembers.map((st: any) => (
            <StaffEditor key={st.user_id} id={st.user_id} name={st.profiles?.full_name ?? 'Stylist'} email={st.profiles?.email ?? null}
              active={st.active} bio={st.bio ?? ''} photoUrl={mediaUrl(st.photo_path)} services={services ?? []}
              selected={(links ?? []).filter((l: any) => l.staff_id === st.user_id).map((l: any) => l.service_id)}
              hours={(hours ?? []).filter((h: any) => h.staff_id === st.user_id).map((h: any) => ({ weekday: h.weekday, start: h.start_time.slice(0, 5), end: h.end_time.slice(0, 5) }))} />
          ))}
        </div>
      )}
    </>
  );
}
