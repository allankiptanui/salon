import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { StaffEditor } from '@/components/staff-editor';
import { PageHeader } from '@/components/ui/page-header';
import { StaffAccessAction } from '@/components/staff-access-action';

export const dynamic = 'force-dynamic';

export default async function Team({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['manager', 'admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : s.branchId;
  const db = admin();
  const serviceScope = 'branch_id.is.null,branch_id.eq.' + branchId;
  const [{ data: staff, error: staffError }, { data: services, error: servicesError }, { data: hours, error: hoursError }, { data: branches }] = await Promise.all([
    db.from('staff_profiles').select('user_id,active,bio,photo_path,branch_id,profiles(full_name,email)')
      .eq('salon_id', s.salonId).eq('branch_id', branchId),
    db.from('salon_services').select('id,name').eq('salon_id', s.salonId).is('deleted_at', null)
      .or(serviceScope).order('name'),
    db.from('staff_hours').select('staff_id,weekday,start_time,end_time,branch_id')
      .eq('salon_id', s.salonId).eq('branch_id', branchId),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name')
  ]);
  if (staffError || servicesError || hoursError) {
    console.error('[team] branch-scoped query failed:',staffError?.message,servicesError?.message,hoursError?.message);
    return <><PageHeader title="Team" /><p role="alert" className="card text-sm text-danger">Team data could not be loaded for this branch.</p></>;
  }
  const staffIds = (staff ?? []).map((st:any)=>st.user_id);
  const [{ data: staffMemberships, error: membershipError }, { data: links, error: linksError }] = await Promise.all([
    staffIds.length ? db.from('salon_memberships').select('user_id,active')
      .eq('salon_id',s.salonId).eq('role','staff').in('user_id',staffIds)
      : Promise.resolve({data:[],error:null}),
    staffIds.length ? db.from('staff_services').select('staff_id,service_id')
      .eq('salon_id',s.salonId).in('staff_id',staffIds)
      : Promise.resolve({data:[],error:null})
  ]);
  if (membershipError || linksError) {
    console.error('[team] membership/link query failed:',membershipError?.message,linksError?.message);
    return <><PageHeader title="Team" /><p role="alert" className="card text-sm text-danger">Team assignments could not be loaded.</p></>;
  }
  const membershipById = new Map((staffMemberships ?? []).map((m: any) => [m.user_id,m]));
  const teamMembers = (staff ?? []).filter((st: any) => membershipById.has(st.user_id));

  return <>
    <PageHeader title="Team" description="Select a branch to manage its stylists, services and weekly working hours." />
    {(branches ?? []).length > 1 && <form method="get" className="mb-5 flex flex-wrap items-end gap-2">
      <label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}>
        {(branches ?? []).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}
      </select></label><button className="btn-ghost">Switch branch</button>
    </form>}
    {!teamMembers.length ? <p className="card text-sm text-muted">No stylists are assigned to this branch.</p> : (
      <div className="space-y-4">
        {teamMembers.map((st: any) => (
          <div key={st.user_id} className="space-y-3">
          {s.role === 'manager' && <StaffAccessAction id={st.user_id} name={st.profiles?.full_name ?? 'Stylist'} active={!!(membershipById.get(st.user_id) as any)?.active} />}
          {(membershipById.get(st.user_id) as any)?.active && <StaffEditor key={st.user_id} id={st.user_id} name={st.profiles?.full_name ?? 'Stylist'} email={st.profiles?.email ?? null}
            active={st.active} bio={st.bio ?? ''} photoUrl={mediaUrl(st.photo_path)} services={services ?? []}
            selected={(links ?? []).filter((l: any) => l.staff_id === st.user_id).map((l: any) => l.service_id)}
            hours={(hours ?? []).filter((h: any) => h.staff_id === st.user_id).map((h: any) => ({ weekday: h.weekday, start: h.start_time.slice(0, 5), end: h.end_time.slice(0, 5) }))} />}
          </div>
        ))}
      </div>
    )}
  </>;
}
