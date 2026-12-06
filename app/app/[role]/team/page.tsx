import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { StaffEditor } from '@/components/staff-editor';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Team() {
  const s = await requireRole(['manager', 'admin']);
  const db = admin();
  const [{ data: staff }, { data: staffMemberships }, { data: services }, { data: links }, { data: hours }] = await Promise.all([
    db.from('staff_profiles').select('user_id,active,bio,photo_path,profiles(full_name,email)').eq('salon_id', s.salonId),
    db.from('salon_memberships').select('user_id').eq('salon_id', s.salonId).eq('role', 'staff').eq('active', true),
    db.from('salon_services').select('id,name').eq('salon_id', s.salonId).is('deleted_at', null).order('name'),
    db.from('staff_services').select('staff_id,service_id').eq('salon_id', s.salonId),
    db.from('staff_hours').select('staff_id,weekday,start_time,end_time').eq('salon_id', s.salonId).eq('branch_id', s.branchId)
  ]);

  // A staff_profiles row can remain after a user is changed to customer.
  // Active salon membership is the source of truth for who belongs on Team.
  const activeStaffIds = new Set((staffMemberships ?? []).map((m: any) => m.user_id));
  const teamMembers = (staff ?? []).filter((st: any) => activeStaffIds.has(st.user_id));

  return (
    <>
      <PageHeader title="Team" description="Set which services each stylist offers and when they work. Customers can only book inside these hours. New stylists are added by an admin." />
      {!teamMembers.length ? <p className="card text-sm text-muted">No stylists yet.</p> : (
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
