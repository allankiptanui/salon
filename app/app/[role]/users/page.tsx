import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { UserAccess } from '@/components/user-actions';
import { ReceptionistOnboarding } from '@/components/receptionist-onboarding';
import { PageHeader } from '@/components/ui/page-header';
import { GlobalAccountControls } from '@/components/global-account-controls';
import { AdminUserDirectory } from '@/components/admin-user-directory';
import { mediaUrl } from '@/lib/media';

export const dynamic = 'force-dynamic';
const ROLES = ['customer', 'staff', 'receptionist', 'manager', 'admin', 'owner'];

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  const me = await requireRole(['admin']);
  const sp = await searchParams;
  const term = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 60);
  const role = ROLES.includes(sp.role ?? '') ? sp.role! : '';
  const db = admin();
  const [{ data: memberships, error: memberError }, { data: customers, error: customerError }, { data: branches, error: branchError }, { data: assignments, error: assignmentError }] = await Promise.all([
    db.from('salon_memberships').select('user_id,role,active').eq('salon_id', me.salonId),
    db.from('salon_customers').select('customer_id,active').eq('salon_id', me.salonId),
    db.from('salon_branches').select('id,name,code').eq('salon_id', me.salonId).eq('active', true).order('name'),
    db.from('salon_branch_assignments').select('user_id,branch_id,active').eq('salon_id', me.salonId)
  ]);
  if (memberError || customerError || branchError || assignmentError) throw new Error('salon_users_unavailable');

  const ids = [...new Set([...(memberships ?? []).map((m: any) => m.user_id), ...(customers ?? []).map((c: any) => c.customer_id)])];
  const [{ data: profiles, error: profileError }, { data: staffPhotos, error: photoError }] = ids.length
    ? await Promise.all([
        db.from('profiles').select('id,full_name,email,phone,created_at,suspended_at').in('id', ids).is('deleted_at', null),
        db.from('staff_profiles').select('user_id,photo_path').eq('salon_id', me.salonId).in('user_id', ids)
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (profileError || photoError) throw new Error('salon_user_profiles_unavailable');

  const memberById = new Map((memberships ?? []).map((m: any) => [m.user_id, m]));
  const customerById = new Map((customers ?? []).map((m: any) => [m.customer_id, m]));
  const photoPathById = new Map<string, string>();
  for (const photo of staffPhotos ?? []) if (photo.photo_path && !photoPathById.has(photo.user_id)) photoPathById.set(photo.user_id, photo.photo_path);
  const branchAssignmentsByUser = new Map<string, Map<string, boolean>>();
  for (const assignment of assignments ?? []) {
    const userAssignments = branchAssignmentsByUser.get(assignment.user_id) ?? new Map<string, boolean>();
    userAssignments.set(assignment.branch_id, !!assignment.active);
    branchAssignmentsByUser.set(assignment.user_id, userAssignments);
  }
  const branchIdsByUser = new Map<string, string[]>();
  for (const [userId, assigned] of branchAssignmentsByUser) {
    branchIdsByUser.set(userId, [...assigned].filter(([, active]) => active).map(([branchId]) => branchId));
  }

  const people = (profiles ?? []).map((profile: any) => {
    const member: any = memberById.get(profile.id);
    const customer: any = customerById.get(profile.id);
    const salonRole = member ? member.role : 'customer';
    const active = member ? member.active : customer?.active;
    const branchAssignments = branchAssignmentsByUser.get(profile.id);
    return {
      id: profile.id,
      name: profile.full_name ?? 'Unnamed account',
      email: profile.email ?? null,
      phone: profile.phone ?? null,
      photoUrl: mediaUrl(photoPathById.get(profile.id)),
      role: salonRole,
      salonInactive: !active,
      globalSuspended: !!profile.suspended_at,
      createdAt: profile.created_at ?? null,
      branches: (branches ?? []).map((branch: any) => ({
        id: branch.id,
        name: branch.name,
        active: branchAssignments?.get(branch.id) ?? false
      }))
    };
  });

  const onboardingCandidates = (profiles ?? []).map((profile: any) => {
    const member: any = memberById.get(profile.id);
    return {
      id: profile.id,
      name: profile.full_name ?? 'Unnamed account',
      email: profile.email ?? null,
      role: member?.role ?? 'customer',
      receptionistAccess: member?.role === 'receptionist' && !!member.active,
      branchIds: branchIdsByUser.get(profile.id) ?? []
    };
  }).filter((candidate: any) => candidate.id !== me.userId);

  return (
    <>
      <PageHeader title="User access" description="Find a person, review their account and manage salon permissions." actions={<a className="btn-ghost" href="/api/v1/admin/export/users">Export CSV</a>} />
      <div className="mb-6"><ReceptionistOnboarding candidates={onboardingCandidates} branches={(branches ?? []) as any[]} /></div>
      <AdminUserDirectory users={people} currentUserId={me.userId} canPromoteAdmin={me.authority === 'owner'} initialQuery={term} initialRole={role} />
    </>
  );
}
