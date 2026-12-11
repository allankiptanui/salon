import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { ProfileForm, PasswordForm } from '@/components/profile-forms';
import { PageHeader } from '@/components/ui/page-header';
import { AccessibilityPreferences } from '@/components/accessibility-preferences';
import { NotificationPreferences } from '@/components/notification-preferences';

export const dynamic = 'force-dynamic';

export default async function Profile() {
  const s = await requireRole(['customer', 'staff', 'manager', 'admin', 'receptionist']);
  const { data } = await admin().from('profiles').select('full_name,phone,email').eq('id', s.userId).single();
  return (
    <>
      <PageHeader title="Profile & preferences" />
      <p className="mt-2 max-w-2xl text-sm text-muted">Manage your personal details, account security, notifications and workspace experience. These settings belong to your account, not the salon’s business configuration.</p>
      <div className="mt-6 grid max-w-3xl gap-6">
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
