import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { ProfileForm, PasswordForm } from '@/components/profile-forms';
import { PageHeader } from '@/components/ui/page-header';
import { AccessibilityPreferences } from '@/components/accessibility-preferences';
import { NotificationPreferences } from '@/components/notification-preferences';

export const dynamic = 'force-dynamic';

export default async function Profile() {
  const s = await requireRole(['customer', 'staff', 'receptionist', 'manager', 'admin']);
  const { data } = await admin().from('profiles').select('full_name,phone,email').eq('id', s.userId).single();
  return (
    <>
      <PageHeader title="Profile & preferences" description="Manage your personal information, account security, notifications and workspace experience." />
      <div className="grid max-w-3xl gap-6">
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
