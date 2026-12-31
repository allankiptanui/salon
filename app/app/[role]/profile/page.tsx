import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { ProfileForm, PasswordForm } from '@/components/profile-forms';
import { PageHeader } from '@/components/ui/page-header';
import { AccessibilityPreferences } from '@/components/accessibility-preferences';
import { NotificationPreferences } from '@/components/notification-preferences';

export const dynamic = 'force-dynamic';

const roleLabel: Record<string, string> = {
  customer: 'Customer',
  staff: 'Stylist',
  receptionist: 'Receptionist',
  manager: 'Manager',
  admin: 'Administrator'
};

export default async function Profile() {
  const s = await requireRole(['customer', 'staff', 'receptionist', 'manager', 'admin']);
  const db = admin();
  const [{ data }, { data: salon }, { data: branches, error: branchError }] = await Promise.all([
    db.from('profiles').select('full_name,phone,email').eq('id', s.userId).single(),
    db.from('salons').select('name').eq('id', s.salonId).maybeSingle(),
    db.from('salon_branches').select('id,name,code').eq('salon_id', s.salonId)
      .in('id', s.branchIds).eq('active', true).order('name')
  ]);
  const branchNames = (branches ?? []).map((branch) => branch.name).filter(Boolean);

  return (
    <>
      <PageHeader title="Profile & preferences" description="Manage your personal information, account security, notifications and workspace experience." />
      <div className="grid max-w-3xl gap-6">
        <section aria-labelledby="membership-heading" className="card space-y-4">
          <div>
            <h2 id="membership-heading" className="text-base font-semibold">Salon membership & branch assignment</h2>
            <p className="mt-1 text-sm text-muted">Your current workspace access. Branch assignments are managed by authorised salon management.</p>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Salon</dt>
              <dd className="mt-1 font-medium">{salon?.name ?? 'Salon details unavailable'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Membership role</dt>
              <dd className="mt-1 font-medium">{roleLabel[s.authority] ?? s.authority}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Branch assignment</dt>
              <dd className="mt-1 font-medium">
                {branchError ? 'Could not load branch assignment' : branchNames.length ? branchNames.join(', ') : 'No active branch assignment'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Assignment status</dt>
              <dd className="mt-1 font-medium">{branchError ? 'Unable to verify' : branchNames.length ? 'Active' : 'Not assigned'}</dd>
            </div>
          </dl>
          {s.role === 'staff' && (
            <p className="border-t border-fg/10 pt-3 text-xs text-muted">
              If the salon or branch shown here is incorrect, contact your salon manager or administrator. You cannot change your own branch assignment.
            </p>
          )}
        </section>
        <section aria-labelledby="personal-details-heading">
          <h2 id="personal-details-heading" className="mb-3 text-base font-semibold">Personal details</h2>
          <ProfileForm fullName={data?.full_name ?? ''} phone={data?.phone ?? ''} email={data?.email ?? ''} />
        </section>
        <section aria-labelledby="security-heading">
          <h2 id="security-heading" className="mb-3 text-base font-semibold">Account security</h2>
          <PasswordForm />
        </section>
        <NotificationPreferences />
        <AccessibilityPreferences userId={s.userId} role={s.role} />
      </div>
    </>
  );
}
