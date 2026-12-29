import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { StaffEditor } from '@/components/staff-editor';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Team() {
  const session = await requireRole(['manager', 'admin']);
  const db = admin();
  const branchFilter = `branch_id.is.null,branch_id.in.(${session.branchIds.join(',')})`;
  const [{ data: staff, error: staffError }, { data: services, error: servicesError }] = await Promise.all([
    db.from('staff_profiles').select('user_id,active,bio,photo_path,profiles(full_name,email)')
      .eq('salon_id', session.salonId).in('branch_id', session.branchIds),
    db.from('salon_services').select('id,name').eq('salon_id', session.salonId)
      .is('deleted_at', null).or(branchFilter).order('name')
  ]);
  if (staffError || servicesError) return <p role="alert" className="card text-sm text-danger">Could not load team data for your assigned branches.</p>;
  const staffIds = (staff ?? []).map((row: any) => row.user_id);
  const [{ data: links, error: linksError }, { data: hours, error: hoursError }] = staffIds.length
    ? await Promise.all([
        db.from('staff_services').select('staff_id,service_id').eq('salon_id', session.salonId).in('staff_id', staffIds),
        db.from('staff_hours').select('staff_id,weekday,start_time,end_time')
          .eq('salon_id', session.salonId).in('staff_id', staffIds).or(branchFilter)
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (linksError || hoursError) return <p role="alert" className="card text-sm text-danger">Could not load team assignments and working hours.</p>;
  return (
    <>
      <PageHeader title="Team" description="Set which services each stylist offers and when they work. Customers can only book inside these hours. New stylists are added by an admin." />
      {!staff?.length ? <p className="card text-sm text-muted">No stylists yet.</p> : (
        <div className="space-y-4">
          {staff.map((st: any) => (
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
